package com.siare.core.application.service;

import com.siare.core.application.port.in.*;
import com.siare.core.application.port.out.*;
import com.siare.core.domain.draft.AcademicDraft.*;
import com.siare.core.domain.draft.DraftGenerationException;
import com.siare.core.domain.document.*;
import java.io.*;
import java.security.*;
import java.util.*;
import java.util.regex.Pattern;

public final class GenerateAcademicDraftService implements GenerateAcademicDraftUseCase {
    private static final int MAX_FRAGMENTS = 32;
    private static final int MAX_DOCUMENTS = 5;
    private static final int MAX_FRAGMENT_CHARS = 6000;
    private static final int INPUT_BUDGET = 56_000;
    private static final Pattern PERSONAL = Pattern.compile(
            "[\\p{L}\\p{N}_.+\\-]+@[\\p{L}\\p{N}_.-]+\\.[A-Za-z]{2,}|(?<!\\d)(?:\\+?\\d[ ()-]*){7,}(?!\\d)");
    public record Captured(Request request, String fingerprint, List<DocumentReference> sources) {}
    public record Snapshot(DocumentMetadata metadata, ExtractedContent content, String fingerprint) {
        @Override public String toString() { return "DraftSnapshot[REDACTED]"; }
    }
    public record Generated(Request request, Response response, String fingerprint) {
        @Override public String toString() { return "GeneratedDraft[REDACTED]"; }
    }
    private final IdentityRepository identities;
    private final SubjectUseCase subjects;
    private final DocumentRepository documents;
    private final AcademicDraftGenerator generator;
    private final DraftAdmission admission;

    public GenerateAcademicDraftService(IdentityRepository identities, SubjectUseCase subjects, DocumentRepository documents,
                                       AcademicDraftGenerator generator, DraftAdmission admission) {
        this.identities = identities; this.subjects = subjects; this.documents = documents;
        this.generator = generator; this.admission = admission;
    }
    @Override public Response generate(UUID owner, UUID subject, Selection selection) {
        return generateCaptured(owner, subject, selection).response();
    }
    public Generated generateCaptured(UUID owner, UUID subject, Selection selection) {
        authorize(owner, subject);
        if (selection == null || selection.documentId() == null || selection.fragmentIndexes() == null
                || selection.fragmentIndexes().isEmpty() || selection.fragmentIndexes().size() > 32
                || new HashSet<>(selection.fragmentIndexes()).size() != selection.fragmentIndexes().size())
            throw new DraftGenerationException(400, "INVALID_DRAFT_REQUEST");
        Snapshot before = snapshot(owner, subject, selection.documentId());
        if (!version(before.metadata()).equals(selection.extractionVersion())) throw changed();
        var selected = new ArrayList<Fragment>();
        for (int index : selection.fragmentIndexes().stream().sorted().toList()) {
            var fragment = before.content().fragments().stream().filter(f -> f.index() == index).findFirst()
                    .orElseThrow(() -> new DraftGenerationException(400, "INVALID_DRAFT_REQUEST"));
            if (fragment.text() == null || fragment.text().isBlank()) throw new DraftGenerationException(422, "INSUFFICIENT_CONTENT");
            selected.add(new Fragment(index, DraftEvidence.reference(fragment.unitType(), fragment.unitNumber()),
                    fragment.unitType(), fragment.unitNumber(), fragment.text()));
        }
        if (selected.stream().mapToInt(f -> f.text().length()).sum() > 100_000) throw new DraftGenerationException(413, "PAYLOAD_TOO_LARGE");
        var request = new Request(1, UUID.randomUUID(), selection.documentId(), selection.extractionVersion(), selection.type(),
                selection.topic(), selection.count(), selection.gridSize(), "es", before.content().warnings(), selected);
        try { DraftEvidence.request(request); }
        catch (DraftGenerationException error) { throw new DraftGenerationException(400, "INVALID_DRAFT_REQUEST"); }
        try (var lease = admission.acquire(owner)) {
            Response result = generate(owner, List.of(selection.documentId()), request);
            authorize(owner, subject);
            Snapshot after;
            try { after = snapshot(owner, subject, selection.documentId()); }
            catch (DraftGenerationException error) {
                if (error.status() == 403 || error.status() == 401) throw error;
                throw changed();
            }
            if (!before.fingerprint().equals(after.fingerprint())) throw changed();
            return new Generated(request, result, before.fingerprint());
        }
    }
    public DraftAdmission.Lease admit(UUID owner) { return admission.acquire(owner); }

    public Selection select(UUID owner, UUID subject, Generation input) {
        var documents = new ArrayList<DocumentSelection>();
        var candidates = new ArrayList<List<ExtractedContent.Fragment>>();
        var snapshots = input.documentIds().stream().map(id -> snapshot(owner, subject, id)).toList();
        var tokens = Arrays.stream(input.topic() == null ? new String[0] : input.topic().toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
                .filter(token -> token.length() >= 3).distinct().toList();
        for (Snapshot snapshot : snapshots) {
            var fragments = snapshot.content().fragments().stream()
                    .filter(f -> f.text() != null && !f.text().isBlank() && !PERSONAL.matcher(f.text()).find())
                    .sorted(Comparator.<ExtractedContent.Fragment>comparingLong(f -> {
                        String text = excerpt(f.text()).toLowerCase(Locale.ROOT);
                        return tokens.stream().filter(text::contains).count();
                    }).reversed().thenComparingInt(ExtractedContent.Fragment::index))
                    .limit(MAX_FRAGMENTS).toList();
            if (fragments.isEmpty()) throw new DraftGenerationException(422, "INSUFFICIENT_CONTENT");
            candidates.add(fragments);
        }
        var indexes = candidates.stream().map(ignored -> new ArrayList<Integer>()).toList();
        int remaining = INPUT_BUDGET, count = 0;
        // Round-robin gives each expressly selected document a share of the input budget.
        for (int rank = 0; rank < MAX_FRAGMENTS && count < MAX_FRAGMENTS; rank++) {
            for (int doc = 0; doc < candidates.size() && count < MAX_FRAGMENTS; doc++) {
                if (rank >= candidates.get(doc).size()) continue;
                var fragment = candidates.get(doc).get(rank);
                int length = excerpt(fragment.text()).length();
                if (length > remaining) continue;
                indexes.get(doc).add(fragment.index()); remaining -= length; count++;
            }
        }
        for (int i = 0; i < snapshots.size(); i++) {
            var metadata = snapshots.get(i).metadata();
            documents.add(new DocumentSelection(metadata.documentId(), version(metadata), indexes.get(i).stream().sorted().toList()));
        }
        var primary = documents.getFirst();
        return new Selection(primary.documentId(), primary.extractionVersion(), input.type(), input.academicScope(),
                input.count(), input.effectiveGridSize(), primary.fragmentIndexes(), documents);
    }

    public void validateInput(Generation input) {
        if (input == null || input.requestId() == null || input.documentIds() == null
                || input.documentIds().isEmpty() || input.documentIds().size() > MAX_DOCUMENTS
                || input.documentIds().stream().anyMatch(Objects::isNull) || new HashSet<>(input.documentIds()).size() != input.documentIds().size()
                || input.type() == null || input.topic() != null && (input.topic().isBlank()
                    || input.topic().length() > 100 || !input.topic().equals(input.topic().strip()) || PERSONAL.matcher(input.topic()).find())
                || input.effectiveGridSize() < 5 || input.effectiveGridSize() > 25
                || input.title() != null && (input.title().isBlank() || input.title().length() > 160
                    || !input.title().equals(input.title().strip()) || input.title().codePoints().anyMatch(Character::isISOControl))
                || input.count() < (input.type().name().equals("QUIZ") ? 1 : 2)
                || input.count() > (input.type().name().equals("QUIZ") ? 50 : 12))
            throw new DraftGenerationException(400, "INVALID_DRAFT_REQUEST");
    }

    private void requirePermissions(UUID owner, Collection<UUID> ids) {
        var permissions = documents.permissions(owner, ids);
        if (ids.stream().anyMatch(id -> !permissions.containsKey(id) || !permissions.get(id).permits(owner)))
            throw new DraftGenerationException(403, "DOCUMENT_AI_PERMISSION_REQUIRED");
    }

    /** Keep human-readable material names inside Spring. The external scope stays generic. */
    public String academicTopic(Selection selection) {
        var titles = new TreeSet<String>(String.CASE_INSENSITIVE_ORDER);
        for (var source : selection.documents()) {
            var metadata = documents.find(source.documentId()).orElseThrow(GenerateAcademicDraftService::changed);
            String filename = metadata.originalFilename();
            String title = filename.substring(0, filename.lastIndexOf('.')).replaceAll("[_-]+", " ").strip();
            if (!title.isBlank()) titles.add(title);
        }
        String topic = String.join(" · ", titles);
        if (topic.isBlank()) return selection.topic();
        int end = Math.min(100, topic.length());
        if (Character.isHighSurrogate(topic.charAt(end - 1))) end--;
        return topic.substring(0, end).strip();
    }

    public Captured capture(UUID owner, UUID subject, Selection selection, UUID requestId) {
        var fragments = new ArrayList<Fragment>();
        var sources = new ArrayList<DocumentReference>();
        var warnings = new LinkedHashSet<String>();
        var fingerprints = new StringBuilder();
        for (var source : selection.documents()) {
            var snapshot = snapshot(owner, subject, source.documentId());
            if (!version(snapshot.metadata()).equals(source.extractionVersion())) throw changed();
            fingerprints.append(snapshot.fingerprint());
            warnings.addAll(snapshot.content().warnings());
            for (int index : source.fragmentIndexes()) {
                var fragment = snapshot.content().fragments().stream().filter(f -> f.index() == index).findFirst()
                        .orElseThrow(GenerateAcademicDraftService::changed);
                if (fragment.text() == null || fragment.text().isBlank() || PERSONAL.matcher(fragment.text()).find()) throw changed();
                String reference = DraftEvidence.reference(fragment.unitType(), fragment.unitNumber());
                int sourceIndex = fragments.size();
                fragments.add(new Fragment(sourceIndex, reference, fragment.unitType(), fragment.unitNumber(), excerpt(fragment.text())));
                sources.add(new DocumentReference(source.documentId(), index, sourceIndex, reference));
            }
        }
        var request = new Request(1, requestId, selection.documentId(), selection.extractionVersion(), selection.type(),
                selection.topic(), selection.count(), selection.gridSize(), "es", List.copyOf(warnings), fragments);
        DraftEvidence.request(request);
        try {
            var digest = MessageDigest.getInstance("SHA-256").digest(fingerprints.toString().getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            return new Captured(request, HexFormat.of().formatHex(digest), List.copyOf(sources));
        } catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("Snapshot fingerprint unavailable"); }
    }

    public Response generate(UUID owner, Collection<UUID> ids, Request request) {
        requirePermissions(owner, ids);
        var response = generator.generate(request);
        DraftEvidence.response(request, response);
        return response;
    }

    private static String excerpt(String text) {
        if (text.length() <= MAX_FRAGMENT_CHARS) return text;
        int end = Character.isHighSurrogate(text.charAt(MAX_FRAGMENT_CHARS - 1)) ? MAX_FRAGMENT_CHARS - 1 : MAX_FRAGMENT_CHARS;
        return text.substring(0, end);
    }
    public com.siare.core.domain.subject.Subject authorize(UUID owner, UUID subject) {
        if (owner == null) throw new DraftGenerationException(401, "UNAUTHORIZED");
        var access = identities.access(owner);
        if (access == null || !owner.equals(access.userId()) || !access.enabled()) throw new DraftGenerationException(403, "FORBIDDEN");
        var found = subjects.get(owner, subject);
        if (!owner.equals(found.userId())) throw new DraftGenerationException(403, "FORBIDDEN");
        if (found.archived()) throw new DraftGenerationException(409, "SUBJECT_ARCHIVED");
        return found;
    }
    public void requireStudent(UUID owner) {
        requireStudent(owner, false);
    }

    public void lockStudent(UUID owner) {
        requireStudent(owner, true);
    }

    private void requireStudent(UUID owner, boolean lock) {
        if (owner == null) throw new DraftGenerationException(401, "UNAUTHORIZED");
        var access = lock ? identities.lockAccess(owner) : identities.access(owner);
        if (access == null || !owner.equals(access.userId()) || !access.enabled() || access.role() != com.siare.core.domain.identity.Role.USER)
            throw new DraftGenerationException(403, "FORBIDDEN");
    }

    public void requirePermissionsFor(UUID owner, Selection selection) {
        requirePermissions(owner, selection.documents().stream().map(DocumentSelection::documentId).toList());
    }

    /** Publication follows the existing identity lock order and prevents mid-commit account disable. */
    public void lockIdentity(UUID owner) {
        var access = identities.lockAccess(owner);
        if (access == null || !owner.equals(access.userId()) || !access.enabled()) throw new DraftGenerationException(403, "FORBIDDEN");
    }
    public Snapshot snapshot(UUID owner, UUID subject, UUID id) {
        var metadata = documents.find(id).orElseThrow(() -> new DraftGenerationException(404, "NOT_FOUND"));
        if (!owner.equals(metadata.ownerId()) || !subject.equals(metadata.subjectId())) throw new DraftGenerationException(403, "FORBIDDEN");
        if (metadata.status() != DocumentStatus.READY || metadata.operationId() == null) throw new DraftGenerationException(409, "TEXT_NOT_READY");
        var content = documents.content(id, metadata.operationId()).orElseThrow(GenerateAcademicDraftService::changed);
        if (!"READY".equals(content.extractionStatus()) || content.text() == null || content.text().isBlank()
                || content.fragments() == null || content.fragments().isEmpty() || content.warnings() == null)
            throw new DraftGenerationException(422, "INSUFFICIENT_CONTENT");
        content = new ExtractedContent(content.fileType(), content.text(), List.copyOf(content.fragments()), content.unitCount(),
                List.copyOf(content.warnings()), content.extractionStatus());
        var current = documents.find(id).orElseThrow(GenerateAcademicDraftService::changed);
        if (!metadata.equals(current)) throw changed();
        return new Snapshot(metadata, content, fingerprint(metadata, content));
    }
    private static String version(DocumentMetadata metadata) { return "operation:" + metadata.operationId(); }
    private static String fingerprint(DocumentMetadata metadata, ExtractedContent content) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            try (var out = new DataOutputStream(new DigestOutputStream(OutputStream.nullOutputStream(), digest))) {
                write(out, metadata.toString()); write(out, content.fileType()); write(out, content.text());
                out.writeInt(content.unitCount()); write(out, content.extractionStatus());
                out.writeInt(content.fragments().size());
                for (var f : content.fragments()) { out.writeInt(f.index()); write(out, f.unitType()); out.writeInt(f.unitNumber()); write(out, f.text()); }
                out.writeInt(content.warnings().size()); for (String warning : content.warnings()) write(out, warning);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException | NoSuchAlgorithmException error) { throw new IllegalStateException("Snapshot fingerprint unavailable"); }
    }
    private static void write(DataOutputStream out, String value) throws IOException {
        if (value == null) { out.writeInt(-1); return; }
        byte[] bytes = value.getBytes(java.nio.charset.StandardCharsets.UTF_8); out.writeInt(bytes.length); out.write(bytes);
    }
    private static DraftGenerationException changed() { return new DraftGenerationException(409, "EXTRACTION_CHANGED"); }
}
