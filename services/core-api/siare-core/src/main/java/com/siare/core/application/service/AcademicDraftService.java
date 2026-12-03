package com.siare.core.application.service;

import com.siare.core.application.port.in.*;
import com.siare.core.application.port.out.*;
import com.siare.core.application.port.out.AcademicDraftRepository.PublicationMode;
import com.siare.core.domain.activity.ActivityBank;
import com.siare.core.domain.activity.ActivityException;
import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.activity.GenerationRequest;
import com.siare.core.domain.activity.SavedActivity;
import com.siare.core.domain.draft.*;
import com.siare.core.domain.draft.AcademicDraft.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;

public final class AcademicDraftService implements AcademicDraftUseCase, StudentActivityGenerationUseCase {
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(AcademicDraftService.class);
    private final GenerateAcademicDraftService generation;
    private final AcademicDraftRepository drafts;
    private final ActivityUseCase activities;
    private final TransactionPort tx;
    private final Clock clock;
    private final GenerateActivityUseCase factory;
    public AcademicDraftService(GenerateAcademicDraftService generation, AcademicDraftRepository drafts,
            ActivityUseCase activities, TransactionPort tx, Clock clock, GenerateActivityUseCase factory) {
        this.generation = generation; this.drafts = drafts; this.activities = activities; this.tx = tx; this.clock = clock;
        this.factory = factory;
    }
    public AcademicDraftService(GenerateAcademicDraftService generation, AcademicDraftRepository drafts,
            ActivityUseCase activities, TransactionPort tx, Clock clock) {
        this(generation, drafts, activities, tx, clock, new GenerateActivityService(new RegisteredActivityFactories()));
    }
    @Override public View create(UUID owner, UUID subject, Selection selection) {
        var generated = generation.generateCaptured(owner, subject, selection);
        var now = clock.instant().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        var d = new StoredAcademicDraft(UUID.randomUUID(), owner, subject, selection, generated.fingerprint(),
                generated.response(), 1, now, now, now.plus(Duration.ofHours(24)), null, null, null);
        return tx.required(() -> {
            generation.authorize(owner, subject);
            if (!drafts.lockActiveSubject(owner, subject)) throw failure(409, "SUBJECT_ARCHIVED");
            currentSources(d); drafts.insert(d); return view(d);
        });
    }
    @Override public View generate(UUID owner, UUID subject, Generation input) {
        return prepare(owner, subject, input, PublicationMode.HUMAN_REVIEW, draft -> {
            available(draft);
            return view(draft);
        });
    }

    @Override public Publication generateAndPublish(UUID owner, UUID subject, Generation input) {
        generation.requireStudent(owner);
        return prepare(owner, subject, input, PublicationMode.AUTOMATIC, draft -> {
            if (draft.activityId() != null) return new Publication(activities.get(owner, draft.activityId()), true);
            // An older, unchanged generation can be recovered with the same request and consecutive number.
            if (draft.revision() != 1) throw failure(409, "GENERATION_RESTART_REQUIRED");
            return publishValidated(draft, draft.id(), publicationFingerprint(draft.id(), draft.revision(), PublicationMode.AUTOMATIC),
                    PublicationMode.AUTOMATIC);
        });
    }

    @Override public SavedActivity publishedActivity(UUID owner, UUID subject, UUID id) {
        generation.requireStudent(owner);
        var draft = owned(owner, id, false);
        if (!subject.equals(draft.subject()) || draft.activityId() == null) throw failure(404, "NOT_FOUND");
        return activities.get(owner, draft.activityId());
    }

    @Override public String suggestedActivityTitle(UUID owner, UUID subject, ActivityFamily family) {
        generation.requireStudent(owner);
        return suggestedTitle(owner, subject, family);
    }

    private <T> T prepare(UUID owner, UUID subject, Generation input, PublicationMode mode,
            java.util.function.Function<StoredAcademicDraft, T> finish) {
        generation.validateInput(input);
        var previous = drafts.find(input.requestId(), false);
        if (previous.isPresent()) return finishExisting(owner, subject, input, mode, finish);
        var activeSubject = generation.authorize(owner, subject);
        try (var lease = generation.admit(owner)) {
            if (drafts.find(input.requestId(), false).isPresent())
                return finishExisting(owner, subject, input, mode, finish);
            var selection = generation.select(owner, subject, input);
            var captured = generation.capture(owner, subject, selection, input.requestId());
            var response = generation.generate(owner, input.documentIds(), captured.request());
            if (mode == PublicationMode.HUMAN_REVIEW) {
                try { preview(subject, selection, response.draft(), captured.sources()); }
                catch (ActivityException ex) {
                    LOG.warn("draft_preview requestId={} code={}", input.requestId(), ex.code());
                    if ("INVALID_CROSSWORD".equals(ex.code())) throw ex;
                    throw DraftGenerationException.invalidContract();
                }
            }
            var now = clock.instant().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
            var draft = new StoredAcademicDraft(input.requestId(), owner, subject, selection, captured.fingerprint(),
                    response, 1, now, now, now.plus(Duration.ofHours(24)), null, null, null);
            return tx.required(() -> {
                lockActor(owner, mode);
                if (!drafts.lockActiveSubject(owner, subject)) throw failure(409, "SUBJECT_ARCHIVED");
                var existing = drafts.find(input.requestId(), true);
                if (existing.isPresent()) return finish.apply(match(owner, subject, input, existing.get()));
                if (mode == PublicationMode.HUMAN_REVIEW) currentSources(draft);
                var named = draft;
                if (input.usesAutomaticNaming()) {
                    long number = drafts.allocateNumber(subject, input.type());
                    String title = input.title() == null ? defaultTitle(activeSubject.name(), input.type(), number) : input.title();
                    named = draft.named(title, input.title());
                }
                drafts.insert(named);
                return finish.apply(named);
            });
        }
    }

    private <T> T finishExisting(UUID owner, UUID subject, Generation input, PublicationMode mode,
            java.util.function.Function<StoredAcademicDraft, T> finish) {
        return tx.required(() -> {
            lockActor(owner, mode);
            boolean active = drafts.lockActiveSubject(owner, subject);
            var draft = match(owner, subject, input, drafts.find(input.requestId(), true).orElseThrow());
            if (!active && (mode == PublicationMode.HUMAN_REVIEW || draft.activityId() == null))
                throw failure(409, "SUBJECT_ARCHIVED");
            return finish.apply(draft);
        });
    }

    private void lockActor(UUID owner, PublicationMode mode) {
        if (mode == PublicationMode.AUTOMATIC) generation.lockStudent(owner);
        else generation.lockIdentity(owner);
    }

    private StoredAcademicDraft match(UUID owner, UUID subject, Generation input, StoredAcademicDraft draft) {
        if (!owner.equals(draft.owner()) || !subject.equals(draft.subject())) throw failure(409, "IDEMPOTENCY_CONFLICT");
        var selection = draft.selection();
        if (!selection.documents().stream().map(DocumentSelection::documentId).toList().equals(input.documentIds())
                || selection.type() != input.type() || !selection.topic().equals(input.academicScope())
                || selection.count() != input.count() || selection.gridSize() != input.effectiveGridSize()
                || (draft.displayTitle() != null) != input.usesAutomaticNaming()
                || !Objects.equals(draft.requestedTitle(), input.title()))
            throw failure(409, "IDEMPOTENCY_CONFLICT");
        return draft;
    }
    @Override public String suggestedTitle(UUID owner, UUID subject, ActivityFamily family) {
        var activeSubject = generation.authorize(owner, subject);
        return defaultTitle(activeSubject.name(), family, drafts.nextNumber(subject, family));
    }
    private String defaultTitle(String subject, ActivityFamily family, long number) {
        return subject + " - " + (family == ActivityFamily.QUIZ ? "Quiz" : "Crucigrama") + " " + number;
    }
    @Override public View get(UUID owner, UUID id) { var d = owned(owner, id, false); available(d); return view(d); }
    @Override public View revise(UUID owner, UUID id, int expected, Bank bank) {
        revisionInput(expected);
        return tx.required(() -> {
            var d = owned(owner, id, false); available(d); expected(d, expected);
            var snapshot = currentSources(d);
            validate(snapshot.request(), bank);
            if (!snapshot.sources().isEmpty()) preview(d.subject(), d.selection(), bank, snapshot.sources());
            if (expected == 2147483646) throw failure(409, "DRAFT_REVISION_CONFLICT");
            var edited = d.edited(bank, clock.instant()); available(edited);
            if (!drafts.updateRevision(edited, expected)) throw failure(409, "DRAFT_REVISION_CONFLICT");
            return view(edited);
        });
    }
    @Override public Publication publish(UUID owner, UUID id, int expected, Boolean confirmed, UUID key) {
        revisionInput(expected);
        // Authorization precedes status or idempotency disclosure, including expired replay.
        var initial = owned(owner, id, false);
        if (!Boolean.TRUE.equals(confirmed)) throw failure(400, "REVIEW_REQUIRED");
        if (key == null) throw failure(400, "INVALID_DRAFT_REQUEST");
        String fingerprint = publicationFingerprint(id, expected, PublicationMode.HUMAN_REVIEW);
        return tx.required(() -> {
            // Lock order is identity, subject, draft; same identity order as account mutations.
            generation.lockIdentity(owner);
            boolean active = drafts.lockActiveSubject(owner, initial.subject());
            var d = owned(owner, id, true);
            if (d.activityId() != null) {
                if (!key.equals(d.publicationKey())) throw published(d);
                if (!fingerprint.equals(d.publicationFingerprint())) throw failure(409, "IDEMPOTENCY_CONFLICT");
                return new Publication(activities.get(owner, d.activityId()), true);
            }
            if (!active) throw failure(409, "SUBJECT_ARCHIVED");
            expected(d, expected);
            return publishValidated(d, key, fingerprint, PublicationMode.HUMAN_REVIEW);
        });
    }

    private Publication publishValidated(StoredAcademicDraft draft, UUID key, String fingerprint, PublicationMode mode) {
        available(draft);
        var selection = draft.selection();
        if (mode == PublicationMode.AUTOMATIC) generation.requirePermissionsFor(draft.owner(), selection);
        var snapshot = currentSources(draft);
        var content = draft.response().draft();
        validate(snapshot.request(), content);
        if (mode == PublicationMode.AUTOMATIC) DraftEvidence.automaticQuality(content);
        String topic = draft.displayTitle() == null ? selection.topic() : generation.academicTopic(selection);
        var bank = toBank(content, snapshot.sources(), topic);
        var saved = snapshot.sources().isEmpty()
                ? activities.create(draft.owner(), draft.subject(), selection.type(), selection.documentId(), topic, bank, selection.count(), selection.gridSize())
                : activities.publishReviewedBank(draft.owner(), draft.subject(), selection.type(), selection.documentId(), topic, bank,
                        selection.count(), selection.gridSize(), draft.displayTitle() == null ? topic : draft.displayTitle());
        // Mongo cannot enlist in MySQL. Recheck the observed extraction and consent before committing both H5 and H3.
        currentSources(draft);
        if (mode == PublicationMode.AUTOMATIC) generation.requirePermissionsFor(draft.owner(), selection);
        available(draft);
        if (!drafts.markPublished(draft.id(), draft.revision(), key, fingerprint, saved.activityId(), clock.instant(), mode))
            throw failure(409, "DRAFT_REVISION_CONFLICT");
        return new Publication(saved, false);
    }

    private StoredAcademicDraft owned(UUID owner, UUID id, boolean lock) {
        if (owner == null) throw failure(401, "UNAUTHORIZED");
        var d = drafts.find(id, lock).orElseThrow(() -> failure(404, "NOT_FOUND"));
        if (!owner.equals(d.owner())) throw failure(403, "FORBIDDEN");
        // Archived subjects can still recover a previously committed publication.
        try { generation.authorize(owner, d.subject()); }
        catch (DraftGenerationException ex) { if (!"SUBJECT_ARCHIVED".equals(ex.code())) throw ex; }
        return d;
    }
    private GenerateAcademicDraftService.Captured currentSources(StoredAcademicDraft d) {
        var s = d.selection();
        if (!s.documents().isEmpty()) {
            var captured = generation.capture(d.owner(), d.subject(), s, d.response().requestId());
            if (!d.extractionFingerprint().equals(captured.fingerprint())) throw failure(409, "EXTRACTION_CHANGED");
            return captured;
        }
        var snapshot = generation.snapshot(d.owner(), d.subject(), s.documentId());
        if (!s.extractionVersion().equals("operation:" + snapshot.metadata().operationId())
                || !d.extractionFingerprint().equals(snapshot.fingerprint())) throw failure(409, "EXTRACTION_CHANGED");
        var fragments = new ArrayList<Fragment>();
        for (int index : s.fragmentIndexes().stream().sorted().toList()) {
            var f = snapshot.content().fragments().stream().filter(item -> item.index() == index).findFirst()
                    .orElseThrow(() -> failure(409, "EXTRACTION_CHANGED"));
            fragments.add(new Fragment(f.index(), DraftEvidence.reference(f.unitType(), f.unitNumber()), f.unitType(), f.unitNumber(), f.text()));
        }
        var request = new Request(1, d.response().requestId(), s.documentId(), s.extractionVersion(), s.type(), s.topic(), s.count(),
                s.gridSize(), "es", snapshot.content().warnings(), fragments);
        return new GenerateAcademicDraftService.Captured(request, snapshot.fingerprint(), List.of());
    }
    private void validate(Request request, Bank bank) {
        try { DraftEvidence.bank(request, bank); }
        catch (DraftGenerationException | NullPointerException | IllegalArgumentException ex) { throw failure(422, "INVALID_DRAFT_CONTENT"); }
    }
    private void available(StoredAcademicDraft d) {
        if (d.activityId() != null) throw published(d);
        if (!clock.instant().isBefore(d.expiresAt())) throw failure(410, "DRAFT_EXPIRED");
    }
    private void expected(StoredAcademicDraft d, int expected) { if (d.revision() != expected) throw failure(409, "DRAFT_REVISION_CONFLICT"); }
    private void revisionInput(int expected) { if (expected < 1 || expected > 2147483646) throw failure(400, "INVALID_DRAFT_REQUEST"); }
    private DraftLifecycleException published(StoredAcademicDraft d) { return new DraftLifecycleException(409, "DRAFT_ALREADY_PUBLISHED", d.activityId()); }
    private static DraftLifecycleException failure(int status, String code) { return new DraftLifecycleException(status, code); }
    private View view(StoredAcademicDraft d) {
        var s = d.selection(); var r = d.response();
        var references = new HashMap<Integer, String>();
        r.draft().questions().forEach(item -> references.put(item.source().fragmentIndex(), item.source().reference()));
        r.draft().words().forEach(item -> references.put(item.source().fragmentIndex(), item.source().reference()));
        var sources = new ArrayList<DocumentReference>();
        int sourceIndex = 0;
        for (var document : s.documents()) for (int index : document.fragmentIndexes()) {
            if (references.containsKey(sourceIndex))
                sources.add(new DocumentReference(document.documentId(), index, sourceIndex, references.get(sourceIndex)));
            sourceIndex++;
        }
        // Claims always refer to original revision 1. A later revision has no ML quality declaration.
        return new View(d.id(), d.subject(), s.documentId(), s.extractionVersion(), s.type(), s.topic(), s.count(), s.gridSize(),
                d.revision(), d.expiresAt(), "AWAITING_REVIEW", r.draft(), r.quality(), 1, r.warnings(), r.generatorVersion(), sources, d.displayTitle());
    }
    private void preview(UUID subject, Selection selection, Bank bank, List<DocumentReference> sources) {
        factory.generate(selection.type(), new GenerationRequest(subject.toString(), selection.topic(),
                toBank(bank, sources, selection.topic()), selection.count(), selection.gridSize()));
    }
    private ActivityBank.Source source(Source s, List<DocumentReference> sources) {
        if (sources.isEmpty()) return new ActivityBank.Source(s.reference(), s.fragmentIndex(), s.quote());
        var document = sources.get(s.fragmentIndex());
        return new ActivityBank.Source(s.reference(), document.fragmentIndex(), s.quote(), document.documentId());
    }
    private ActivityBank toBank(Bank draft, List<DocumentReference> sources, String topic) {
        return new ActivityBank(true, draft.questions().stream().map(q -> new ActivityBank.Question(q.id(), q.prompt(),
                q.options().stream().map(o -> new ActivityBank.Option(o.id(), o.text())).toList(), q.correctOptionId(), topic, source(q.source(), sources), q.explanation())).toList(),
                draft.words().stream().map(w -> new ActivityBank.Word(w.id(), w.answer(), w.clue(), topic, source(w.source(), sources), w.explanation())).toList());
    }
    private String publicationFingerprint(UUID id, int revision, PublicationMode mode) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest((id + ":" + revision + ":" + (mode == PublicationMode.HUMAN_REVIEW ? "true" : mode.name())).getBytes(StandardCharsets.UTF_8))); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("Publication fingerprint unavailable"); }
    }
}
