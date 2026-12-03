package com.siare.core;

import com.siare.core.application.port.in.*;
import com.siare.core.application.port.out.*;
import com.siare.core.application.service.*;
import com.siare.core.domain.account.User;
import com.siare.core.domain.activity.*;
import com.siare.core.domain.document.*;
import com.siare.core.domain.draft.*;
import com.siare.core.domain.draft.AcademicDraft.*;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.*;
import org.springframework.boot.webmvc.test.autoconfigure.*;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;
import static com.siare.core.AcademicDraftContractTests.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real persistence and HTTP security; only the ML producer and Mongo port use synthetic fixtures. */
@SpringBootTest
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class AcademicDraftLifecycleTests {
    @DynamicPropertySource static void storage(DynamicPropertyRegistry p) {
        String url = System.getenv("H5D_TEST_MYSQL_URL");
        if (url == null || url.isBlank()) p.add("spring.datasource.url", () -> "jdbc:h2:mem:siare_h5d;MODE=MySQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE");
        else {
            if (!url.matches("jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/siare_h5d_test\\?.*")) throw new IllegalStateException("Requires isolated loopback siare_h5d_test");
            p.add("spring.datasource.url", () -> url);
            p.add("spring.datasource.username", () -> System.getenv("H5D_TEST_MYSQL_USER"));
            p.add("spring.datasource.password", () -> System.getenv("H5D_TEST_MYSQL_PASSWORD"));
            p.add("spring.datasource.driver-class-name", () -> "com.mysql.cj.jdbc.Driver");
        }
    }
    @Autowired AcademicDraftUseCase production;
    @org.springframework.test.context.bean.override.mockito.MockitoBean AcademicDraftGenerator provider;
    @Autowired AcademicDraftRepository drafts;
    @Autowired ActivityUseCase activities;
    @Autowired IdentityRepository identities;
    @Autowired SubjectUseCase subjects;
    @Autowired UserRepository users;
    @Autowired DocumentRepository documents;
    @Autowired SessionService sessions;
    @Autowired TransactionPort tx;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;
    @Autowired MockMvc mvc;
    UUID owner, foreign, subject;
    String token, foreignToken;
    MutableClock clock;
    AcademicDraftService service;
    Request fixture;
    DocumentMetadata metadata;
    ExtractedContent content;
    static final class MutableClock extends Clock {
        Instant now = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
    @BeforeEach void setup() {
        reset(documents); clock = new MutableClock(); owner = UUID.randomUUID(); foreign = UUID.randomUUID();
        for (UUID user : List.of(owner, foreign)) users.save(new User(user, "Synthetic H5D", user + "@example.test", "unused-hash", clock.instant()));
        subject = subjects.create(owner, "H5D pruebas", null).id();
        token = sessions.open(owner).accessToken(); foreignToken = sessions.open(foreign).accessToken();
        fixture("quiz");
        when(provider.generate(any())).thenThrow(new DraftGenerationException(503, "GENERATION_DISABLED"));
        var generation = new GenerateAcademicDraftService(identities, subjects, documents, AcademicDraftContractTests::echo, new DraftAdmission(clock));
        service = new AcademicDraftService(generation, drafts, activities, tx, clock);
    }
    void fixture(String family) {
        fixture = request(family);
        metadata = new DocumentMetadata(fixture.documentId(), subject, owner, "synthetic-grid-id", "synthetic.pdf", "application/pdf", 10, "synthetic-checksum",
                DocumentStatus.READY, clock.instant(), clock.instant(), null, UUID.fromString(fixture.extractionVersion().substring(10)), null);
        content = new ExtractedContent("PDF", String.join("\n", fixture.fragments().stream().map(Fragment::text).toList()) + "\nUNSELECTED_PRIVATE_TEXT",
                fixture.fragments().stream().map(f -> new ExtractedContent.Fragment(f.index(), f.unitType(), f.unitNumber(), f.text())).toList(),
                fixture.fragments().size(), fixture.extractionWarnings(), "READY");
        when(documents.find(fixture.documentId())).thenAnswer(i -> Optional.of(metadata));
        when(documents.content(eq(fixture.documentId()), any())).thenAnswer(i -> Optional.of(content));
        when(documents.permissions(eq(owner), anyCollection())).thenAnswer(call -> {
            var id = fixture.documentId();
            return Map.of(id, DocumentAiPermission.grant(owner, DocumentAiPermission.NOTICE_VERSION, clock.instant()));
        });
    }
    Selection selection() { return new Selection(fixture.documentId(), fixture.extractionVersion(), fixture.type(), fixture.topic(), fixture.count(), fixture.gridSize(), fixture.fragments().stream().map(Fragment::index).toList()); }
    AcademicDraftUseCase.View create() { return service.create(owner, subject, selection()); }
    String path(UUID id) { return "/api/v1/activity-drafts/" + id; }
    String publishBody(int revision, UUID key) { return json.writeValueAsString(Map.of("draftRevision", revision, "reviewConfirmed", true, "idempotencyKey", key)); }
    Bank edited(Bank bank) {
        var q = bank.questions().getFirst();
        return new Bank(false, List.of(new Question(q.id(), q.prompt() + " (revisada)", q.options(), q.correctOptionId(), q.topic(), q.source(), q.explanation() + " Revisada.")), List.of());
    }
    void code(Runnable action, String code) {
        assertThatThrownBy(action::run).isInstanceOfAny(DraftLifecycleException.class, DraftGenerationException.class)
                .satisfies(e -> assertThat(e instanceof DraftLifecycleException l ? l.code() : ((DraftGenerationException)e).code()).isEqualTo(code));
    }
    @Test void createPersistsPrivateDraftAndExpiresIn24HoursWithoutRetainingDocumentText() throws Exception {
        var view = create(); var stored = drafts.find(view.draftId(), false).orElseThrow();
        assertThat(service.get(owner, view.draftId())).isEqualTo(view);
        assertThat(view.draft().validated()).isFalse(); assertThat(view.qualityAppliesToRevision()).isEqualTo(1);
        assertThat(stored.expiresAt()).isEqualTo(stored.createdAt().plus(Duration.ofHours(24)));
        assertThat(stored.extractionFingerprint()).hasSize(64);
        assertThat(db.queryForObject("SELECT private_response_json FROM academic_drafts WHERE id=?", String.class, view.draftId().toString())).doesNotContain("UNSELECTED_PRIVATE_TEXT");
        mvc.perform(get(path(view.draftId())).header("Authorization", "Bearer " + token)).andExpect(status().isForbidden())
                .andExpect(header().string("Cache-Control", "no-store")).andExpect(jsonPath("$.draft").doesNotExist());
        assertThat(view.toString() + stored.toString() + view.draft().toString()).doesNotContain(view.draft().questions().getFirst().explanation());
    }
    @Test void editIncrementsRevisionAndDoesNotReattributeMlQuality() throws Exception {
        var original = create(); var bank = edited(original.draft());
        mvc.perform(put(path(original.draftId())).header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("draftRevision", 1, "draft", bank))))
                .andExpect(status().isForbidden());
        var revised = service.revise(owner, original.draftId(), 1, bank);
        assertThat(revised.draftRevision()).isEqualTo(2);
        assertThat(revised.qualityAppliesToRevision()).isEqualTo(1);
        assertThat(revised.draft().validated()).isFalse();
        code(() -> service.revise(owner, original.draftId(), 1, bank), "DRAFT_REVISION_CONFLICT");
        assertThat(service.get(owner, original.draftId()).draft()).isEqualTo(bank);
        var key = UUID.randomUUID();
        code(() -> service.publish(owner, original.draftId(), 1, true, key), "DRAFT_REVISION_CONFLICT");
        assertThat(service.publish(owner, original.draftId(), 2, true, key).activity().documentId()).isEqualTo(fixture.documentId());
    }
    @ParameterizedTest @ValueSource(strings={"quiz", "crossword"})
    void publishesThroughRealH3AndReplaysAfterLostResponseWithoutLeakingSolutions(String family) throws Exception {
        fixture(family); var view = create(); var key = UUID.randomUUID();
        var first = service.publish(owner, view.draftId(), 1, true, key);
        var retry = service.publish(owner, view.draftId(), 1, true, key);
        assertThat(first.replayed()).isFalse();
        assertThat(retry.replayed()).isTrue();
        assertThat(retry.activity()).isEqualTo(first.activity());
        String body = json.writeValueAsString(ActivityViews.view(first.activity()));
        assertThat(body).doesNotContain("correctOptionId", "explanation", "quote", "placements", "answer");
        var stored = drafts.find(view.draftId(), false).orElseThrow();
        assertThat(activities.get(owner, stored.activityId()).content().family()).isEqualTo(fixture.type());
        var answers = new HashMap<String,String>();
        view.draft().questions().forEach(q -> answers.put(q.id(), q.correctOptionId())); view.draft().words().forEach(w -> answers.put(w.id(), w.answer()));
        assertThat(activities.submit(owner, stored.activityId(), UUID.randomUUID(), answers, 1).score()).isEqualTo(1);
        mvc.perform(get(path(view.draftId())).header("Authorization", "Bearer " + token)).andExpect(status().isForbidden()).andExpect(jsonPath("$.fields.activityId").doesNotExist());
        code(() -> service.revise(owner, view.draftId(), 1, view.draft()), "DRAFT_ALREADY_PUBLISHED");
        code(() -> service.publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "DRAFT_ALREADY_PUBLISHED");
        code(() -> service.publish(owner, view.draftId(), 2, true, key), "IDEMPOTENCY_CONFLICT");
        clock.now = clock.now.plus(Duration.ofDays(2)); subjects.archive(owner, subject);
        assertThat(service.publish(owner, view.draftId(), 1, true, key).activity().activityId()).isEqualTo(stored.activityId());
    }
    @Test void simultaneousPublicationsCommitOneActivityAndOneDurableKey() throws Exception {
        var view = create(); var key = UUID.randomUUID(); var barrier = new CyclicBarrier(6); var pool = Executors.newFixedThreadPool(6);
        try {
            var calls = new ArrayList<Future<AcademicDraftUseCase.Publication>>();
            for (int i=0; i<6; i++) calls.add(pool.submit(() -> { barrier.await(10, TimeUnit.SECONDS); return service.publish(owner, view.draftId(), 1, true, key); }));
            var results = new ArrayList<AcademicDraftUseCase.Publication>(); for (var call : calls) results.add(call.get(30, TimeUnit.SECONDS));
            assertThat(results.stream().map(r -> r.activity().activityId()).distinct()).hasSize(1);
            assertThat(results.stream().filter(r -> !r.replayed())).hasSize(1);
            assertThat(db.queryForObject("SELECT COUNT(*) FROM academic_activities WHERE subject_id=?", Integer.class, subject.toString())).isEqualTo(1);
        } finally { pool.shutdownNow(); }
    }
    @Test void concurrentEditsUseOptimisticRevisionCheck() throws Exception {
        var view = create(); var barrier = new CyclicBarrier(2); var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<String> action = () -> { barrier.await(10, TimeUnit.SECONDS); try { service.revise(owner, view.draftId(), 1, edited(view.draft())); return "OK"; }
                catch (DraftLifecycleException ex) { return ex.code(); } };
            var a = pool.submit(action); var b = pool.submit(action);
            assertThat(List.of(a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS))).containsExactlyInAnyOrder("OK", "DRAFT_REVISION_CONFLICT");
        } finally { pool.shutdownNow(); }
    }
    @Test void rollbackAfterH3InsertLeavesDraftUnpublishedAndKeyReusable() {
        var view = create(); var key = UUID.randomUUID(); ActivityUseCase failing = mock(ActivityUseCase.class);
        when(failing.create(any(), any(), any(), any(), any(), any(), anyInt(), anyInt())).thenAnswer(i -> {
            activities.create(i.getArgument(0), i.getArgument(1), i.getArgument(2), i.getArgument(3), i.getArgument(4), i.getArgument(5), i.getArgument(6), i.getArgument(7));
            throw new IllegalStateException("Synthetic failure after H3 insert");
        });
        var generation = new GenerateAcademicDraftService(identities, subjects, documents, AcademicDraftContractTests::echo, new DraftAdmission(clock));
        var faulty = new AcademicDraftService(generation, drafts, failing, tx, clock);
        assertThatThrownBy(() -> faulty.publish(owner, view.draftId(), 1, true, key)).hasMessageContaining("Synthetic failure");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM academic_activities WHERE subject_id=?", Integer.class, subject.toString())).isZero();
        assertThat(drafts.find(view.draftId(), false).orElseThrow().activityId()).isNull();
        assertThat(service.publish(owner, view.draftId(), 1, true, key).replayed()).isFalse();
    }
    @Test void changedDocumentAfterH3InsertRollsBackAndSameOperationTextMutationIsDetected() {
        var view = create(); var original = content;
        var generation = new GenerateAcademicDraftService(identities, subjects, documents, AcademicDraftContractTests::echo, new DraftAdmission(clock));
        ActivityUseCase changed = mock(ActivityUseCase.class);
        when(changed.create(any(), any(), any(), any(), any(), any(), anyInt(), anyInt())).thenAnswer(i -> {
            var result = activities.create(i.getArgument(0), i.getArgument(1), i.getArgument(2), i.getArgument(3), i.getArgument(4), i.getArgument(5), i.getArgument(6), i.getArgument(7));
            content = new ExtractedContent(original.fileType(), original.text() + " changed", original.fragments(), original.unitCount(), original.warnings(), "READY"); return result;
        });
        code(() -> new AcademicDraftService(generation, drafts, changed, tx, clock).publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "EXTRACTION_CHANGED");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM academic_activities WHERE subject_id=?", Integer.class, subject.toString())).isZero();
        code(() -> service.publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "EXTRACTION_CHANGED");
        code(() -> service.revise(owner, view.draftId(), 1, view.draft()), "EXTRACTION_CHANGED");
    }
    @Test void exactExpiryArchivedSubjectAndMissingConfirmationPreventPublication() throws Exception {
        var view = create(); var key = UUID.randomUUID(); var start = clock.now;
        clock.now = start.plus(Duration.ofHours(24)).minusNanos(1); assertThat(service.get(owner, view.draftId())).isNotNull();
        clock.now = start.plus(Duration.ofHours(24));
        code(() -> service.get(owner, view.draftId()), "DRAFT_EXPIRED");
        code(() -> service.revise(owner, view.draftId(), 1, view.draft()), "DRAFT_EXPIRED");
        code(() -> service.publish(owner, view.draftId(), 1, true, key), "DRAFT_EXPIRED");
        clock.now = start;
        code(() -> service.publish(owner, view.draftId(), 1, false, key), "REVIEW_REQUIRED");
        code(() -> service.publish(owner, view.draftId(), 1, null, key), "REVIEW_REQUIRED");
        subjects.archive(owner, subject); code(() -> service.publish(owner, view.draftId(), 1, true, key), "SUBJECT_ARCHIVED");
    }
    @Test void foreignUsersAnonymousAndDisabledIdentityCannotReadEditPublishOrReplay() throws Exception {
        var view = create(); var key = UUID.randomUUID();
        mvc.perform(get(path(view.draftId()))).andExpect(status().isUnauthorized()).andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get(path(view.draftId())).header("Authorization", "Bearer " + foreignToken)).andExpect(status().isForbidden());
        mvc.perform(put(path(view.draftId())).header("Authorization", "Bearer " + foreignToken).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("draftRevision", 1, "draft", view.draft())))).andExpect(status().isForbidden());
        mvc.perform(post(path(view.draftId()) + "/publish").header("Authorization", "Bearer " + foreignToken).contentType(MediaType.APPLICATION_JSON)
                .content(publishBody(1, key))).andExpect(status().isForbidden());
        service.publish(owner, view.draftId(), 1, true, key);
        code(() -> service.publish(foreign, view.draftId(), 1, true, key), "FORBIDDEN");
        db.update("UPDATE user_access SET enabled=FALSE WHERE user_id=?", owner.toString());
        code(() -> service.publish(owner, view.draftId(), 1, true, key), "FORBIDDEN");
    }
    @Test void rejectsUnsupportedAnswersCitationsValidatedBanksAndForgedAuthorityFields() throws Exception {
        var view = create(); var q = view.draft().questions().getFirst();
        var wrongSource = new Source(q.source().reference(), q.source().fragmentIndex(), q.source().unitType(), q.source().unitNumber(), "Invented citation");
        var wrongReference = new Source("Página 99", q.source().fragmentIndex(), q.source().unitType(), q.source().unitNumber(), q.source().quote());
        for (var source : List.of(wrongSource, wrongReference)) code(() -> service.revise(owner, view.draftId(), 1,
                new Bank(false, List.of(new Question(q.id(), q.prompt(), q.options(), q.correctOptionId(), q.topic(), source, q.explanation())), List.of())), "INVALID_DRAFT_CONTENT");
        code(() -> service.revise(owner, view.draftId(), 1, new Bank(true, view.draft().questions(), List.of())), "INVALID_DRAFT_CONTENT");
        code(() -> service.revise(owner, view.draftId(), 1, new Bank(false, List.of(new Question(q.id(), q.prompt(), q.options(), "missing", q.topic(), q.source(), q.explanation())), List.of())), "INVALID_DRAFT_CONTENT");
        for (String field : List.of("ownerId", "quality", "generatorVersion", "score")) mvc.perform(put(path(view.draftId())).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("draftRevision", 1, "draft", view.draft(), field, "forged"))))
                .andExpect(status().isForbidden()).andExpect(header().string("Cache-Control", "no-store"));
        assertThat(service.get(owner, view.draftId()).draftRevision()).isEqualTo(1);
    }
    @Test void unconfiguredGeneratorRejectsGenerationAndCreationDoesNotAcceptPrivateFields() throws Exception {
        code(() -> production.create(owner, subject, selection()), "GENERATION_DISABLED");
        mvc.perform(post("/api/v1/subjects/" + subject + "/activity-generation").header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(selection()))).andExpect(status().isBadRequest());
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId()), fixture.type(), fixture.topic(), fixture.count(), fixture.gridSize(), true);
        mvc.perform(post("/api/v1/subjects/" + subject + "/activity-generation").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(generationBody(input)))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("GENERATION_DISABLED"))
                .andExpect(header().string("Cache-Control", "no-store"));
    }
    @Test void generationChecksConsentOwnershipAndReadyBeforeCallingProvider() {
        var original = metadata;
        var input = new Generation(UUID.randomUUID(), List.of(original.documentId()), fixture.type(), fixture.topic(), 1, 15, true);
        when(documents.permissions(owner, input.documentIds())).thenReturn(Map.of());
        code(() -> service.generate(owner, subject, input), "DOCUMENT_AI_PERMISSION_REQUIRED");
        metadata = new DocumentMetadata(original.documentId(), subject, foreign, original.gridfsId(), original.originalFilename(),
                original.contentType(), original.sizeBytes(), original.checksum(), DocumentStatus.READY, original.createdAt(),
                original.processedAt(), null, original.operationId(), null);
        code(() -> service.generate(owner, subject, input), "FORBIDDEN");
        metadata = new DocumentMetadata(original.documentId(), subject, owner, original.gridfsId(), original.originalFilename(),
                original.contentType(), original.sizeBytes(), original.checksum(), DocumentStatus.UPLOADED, original.createdAt(),
                original.processedAt(), null, null, null);
        code(() -> service.generate(owner, subject, input), "TEXT_NOT_READY");
        assertThat(drafts.find(input.requestId(), false)).isEmpty();
    }
    @Test void multiDocumentGenerationReplaysSameDraftAndPublishesSourceWithoutAnswerKey() {
        UUID other = UUID.randomUUID();
        when(documents.find(other)).thenReturn(Optional.of(new DocumentMetadata(other, subject, owner, "synthetic-other",
                "synthetic-other.pdf", "application/pdf", 10, "test-checksum", DocumentStatus.READY, clock.instant(),
                clock.instant(), null, metadata.operationId(), null)));
        when(documents.content(eq(other), any())).thenReturn(Optional.of(content));
        var calls = new java.util.concurrent.atomic.AtomicInteger();
        var generator = new GenerateAcademicDraftService(identities, subjects, documents, r -> {
            calls.incrementAndGet();
            assertThat(r.fragments()).hasSize(2);
            var response = echo(r);
            var question = response.draft().questions().getFirst();
            var source = question.source();
            var onSecond = new Question(question.id(), question.prompt(), question.options(), question.correctOptionId(),
                    question.topic(), new Source(source.reference(), 1, source.unitType(), source.unitNumber(), source.quote()), question.explanation());
            return new Response(1, r.requestId(), r.documentId(), r.extractionVersion(), r.type(), r.topic(), r.count(),
                    "DRAFT", "synthetic-test", new Bank(false, List.of(onSecond), List.of()), response.warnings(), response.quality());
        }, new DraftAdmission(clock));
        var lifecycle = new AcademicDraftService(generator, drafts, activities, tx, clock);
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId(), other), fixture.type(), fixture.topic(), 1, 15, true);
        code(() -> lifecycle.generate(owner, subject, input), "DOCUMENT_AI_PERMISSION_REQUIRED");
        assertThat(calls.get()).isZero();
        var grant = DocumentAiPermission.grant(owner, DocumentAiPermission.NOTICE_VERSION, clock.instant());
        when(documents.permissions(owner, input.documentIds())).thenReturn(Map.of(fixture.documentId(), grant, other, grant));
        var initial = lifecycle.generate(owner, subject, input);
        assertThat(lifecycle.generate(owner, subject, input)).isEqualTo(initial);
        assertThat(calls.get()).isEqualTo(1);
        assertThat(initial.sources()).containsExactly(new DocumentReference(other, 0, 1, "Página 1"));
        assertThat(activities.list(owner, subject, null, 20)).isEmpty();
        var revised = lifecycle.revise(owner, initial.draftId(), 1, edited(initial.draft()));
        code(() -> lifecycle.revise(owner, initial.draftId(), 1, revised.draft()), "DRAFT_REVISION_CONFLICT");
        var key = UUID.randomUUID();
        var saved = lifecycle.publish(owner, revised.draftId(), 2, true, key).activity();
        assertThat(lifecycle.publish(owner, revised.draftId(), 2, true, key).activity().activityId()).isEqualTo(saved.activityId());
        var publicView = json.writeValueAsString(ActivityViews.view(saved));
        assertThat(publicView).contains(other.toString()).doesNotContain("correctOptionId", "quote");
        var question = revised.draft().questions().getFirst();
        var result = activities.submit(owner, saved.activityId(), UUID.randomUUID(), Map.of(question.id(), question.correctOptionId()), 800);
        assertThat(activities.result(owner, saved.activityId(), result.attemptId()).score()).isEqualTo(1.0);
    }
    @Test void namesArePersistentAndIndependentOfTopicAndRetriedGeneration() throws Exception {
        var key = UUID.randomUUID();
        var ids = List.of(fixture.documentId());
        var custom = new Generation(key, ids, ActivityFamily.QUIZ, null, 1, null, null, "Mi repaso");
        String suggested = "H5D pruebas - Quiz ";
        String namePath = "/api/v1/subjects/" + subject + "/activity-generation/name/QUIZ";
        mvc.perform(get(namePath).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value(suggested + "1"));
        var draft = service.generate(owner, subject, custom);
        assertThat(draft.title()).isEqualTo("Mi repaso");
        assertThat(service.generate(owner, subject, custom)).isEqualTo(draft);
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.QUIZ)).isEqualTo(suggested + "2");
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.CROSSWORD)).endsWith("Crucigrama 1");
        var revised = service.revise(owner, key, 1, edited(draft.draft()));
        when(documents.permissions(owner, ids)).thenReturn(Map.of());
        var published = service.publish(owner, key, revised.draftRevision(), true, key).activity();
        assertThat(activities.get(owner, published.activityId()).title()).isEqualTo("Mi repaso");
        assertThat(published.topic()).isEqualTo("synthetic");
        var automatic = new Generation(UUID.randomUUID(), ids, ActivityFamily.QUIZ, null, 1, null, null, null);
        code(() -> service.generate(owner, subject, automatic), "DOCUMENT_AI_PERMISSION_REQUIRED");
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.QUIZ)).isEqualTo(suggested + "2");
        when(documents.permissions(owner, ids)).thenReturn(Map.of(fixture.documentId(),
                DocumentAiPermission.grant(owner, DocumentAiPermission.NOTICE_VERSION, clock.instant())));
        assertThat(service.generate(owner, subject, automatic).title()).isEqualTo(suggested + "2");
    }
    @Test void concurrentGeneratorsAllocateDistinctNumbersEvenWhenTheyReadTheSameSuggestion() throws Exception {
        var running = new CountDownLatch(2);
        AcademicDraftGenerator producer = request -> {
            running.countDown();
            try {
                if (!running.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Expected both generators");
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(ex);
            }
            return echo(request);
        };
        var multipleProcesses = new ArrayList<AcademicDraftService>();
        for (int i = 0; i < 2; i++)
            multipleProcesses.add(new AcademicDraftService(new GenerateAcademicDraftService(identities, subjects, documents,
                    producer, new DraftAdmission(clock)), drafts, activities, tx, clock));
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var jobs = multipleProcesses.stream().map(instance -> workers.submit(() -> instance.generate(owner, subject,
                    new Generation(UUID.randomUUID(), List.of(fixture.documentId()), ActivityFamily.QUIZ, null, 1, null, null, null)))).toList();
            assertThat(List.of(jobs.getFirst().get(10, TimeUnit.SECONDS).title(), jobs.getLast().get(10, TimeUnit.SECONDS).title()))
                    .containsExactlyInAnyOrder("H5D pruebas - Quiz 1", "H5D pruebas - Quiz 2");
        }
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.QUIZ)).endsWith("Quiz 3");
    }
    @Test void changedVersionNotReadyAndReassignedDocumentBlockPublication() {
        var view = create(); var original = metadata;
        metadata = new DocumentMetadata(original.documentId(), subject, owner, original.gridfsId(), original.originalFilename(), original.contentType(), original.sizeBytes(), original.checksum(),
                DocumentStatus.READY, original.createdAt(), original.processedAt(), null, UUID.randomUUID(), null);
        code(() -> service.publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "EXTRACTION_CHANGED");
        metadata = new DocumentMetadata(original.documentId(), subject, owner, original.gridfsId(), original.originalFilename(), original.contentType(), original.sizeBytes(), original.checksum(),
                DocumentStatus.UPLOADED, original.createdAt(), original.processedAt(), null, original.operationId(), null);
        code(() -> service.publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "TEXT_NOT_READY");
        metadata = new DocumentMetadata(original.documentId(), subject, foreign, original.gridfsId(), original.originalFilename(), original.contentType(), original.sizeBytes(), original.checksum(),
                DocumentStatus.READY, original.createdAt(), original.processedAt(), null, original.operationId(), null);
        code(() -> service.publish(owner, view.draftId(), 1, true, UUID.randomUUID()), "FORBIDDEN");
        assertThat(drafts.find(view.draftId(), false).orElseThrow().activityId()).isNull();
    }
    @Test void crosswordClueExplanationAndNormalizedAnswerCanBeRevisedThenPublished() {
        fixture("crossword"); var view = create(); var word = view.draft().words().getFirst();
        var words = new ArrayList<>(view.draft().words());
        words.set(0, new Word(word.id(), word.answer().toLowerCase(Locale.ROOT), word.clue() + " Revisada.", word.topic(), word.source(), word.explanation() + " Revisada."));
        var revised = service.revise(owner, view.draftId(), 1, new Bank(false, List.of(), words));
        assertThat(revised.draftRevision()).isEqualTo(2); assertThat(revised.qualityAppliesToRevision()).isEqualTo(1);
        assertThat(service.publish(owner, view.draftId(), 2, true, UUID.randomUUID()).activity().content().family()).isEqualTo(ActivityFamily.CROSSWORD);
        assertThat(drafts.find(view.draftId(), false).orElseThrow().response().draft().words().getFirst().explanation()).endsWith("Revisada.");
    }
    @Test void h3ImpossibleCrosswordKeepsReviewAndDoesNotConsumePublicationKey() {
        fixture("crossword");
        String text = "AAA y BBB son palabras sintéticas sin letras comunes.";
        content = new ExtractedContent("PDF", text, List.of(new ExtractedContent.Fragment(0, "page", 1, text)), 1, List.of(), "READY");
        var s = selection(); s = new Selection(s.documentId(), s.extractionVersion(), s.type(), s.topic(), 2, 5, List.of(0));
        AcademicDraftGenerator synthetic = r -> {
            var source = new Source("Página 1", 0, "page", 1, text);
            var bank = new Bank(false, List.of(), List.of(new Word("a", "AAA", "Primera", r.topic(), source, "Cita sintética."), new Word("b", "BBB", "Segunda", r.topic(), source, "Cita sintética.")));
            return new Response(1, r.requestId(), r.documentId(), r.extractionVersion(), r.type(), r.topic(), r.count(), "DRAFT", "synthetic-test", bank, List.of(), new Quality(true, new Checks(true,true,true,true,true,true)));
        };
        var generation = new GenerateAcademicDraftService(identities, subjects, documents, synthetic, new DraftAdmission(clock));
        var custom = new AcademicDraftService(generation, drafts, activities, tx, clock); var view = custom.create(owner, subject, s);
        assertThatThrownBy(() -> custom.publish(owner, view.draftId(), 1, true, UUID.randomUUID())).isInstanceOf(ActivityException.class)
                .satisfies(e -> assertThat(((ActivityException)e).code()).isEqualTo("INVALID_CROSSWORD"));
        assertThat(custom.get(owner, view.draftId()).draftRevision()).isEqualTo(1);
        assertThat(drafts.find(view.draftId(), false).orElseThrow().publicationKey()).isNull();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM academic_activities WHERE subject_id=?", Integer.class, subject.toString())).isZero();
    }
    @Test void publicWireRejectsForgedAuthoritiesSolutionsDuplicateKeysAndOversizedBodies() throws Exception {
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId()), fixture.type(), fixture.topic(), 1, 15, true);
        String good = generationBody(input);
        for (String bad : List.of(good.replace("\"count\":1", "\"count\":\"1\""),
                good.replace("\"count\":1", "\"count\":1,\"count\":1"),
                good.replace("\"count\":1", "\"count\":1,\"ownerId\":\"" + foreign + "\""),
                good.replace("\"count\":1", "\"count\":1,\"correctOptionIndex\":0"),
                good.replace("\"count\":1", "\"count\":1,\"reviewConfirmed\":true"), good + " {}")) {
            mvc.perform(post(generationPath()).header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON).content(bad))
                    .andExpect(status().isBadRequest()).andExpect(header().string("Cache-Control", "no-store"));
        }
        mvc.perform(post(generationPath()).header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content(" ".repeat(16_385))).andExpect(status().isPayloadTooLarge());
        verifyNoInteractions(provider);
    }

    private String generationBody(Generation input) {
        var body = new HashMap<String, Object>(Map.of("requestId", input.requestId(), "documentIds", input.documentIds(),
                "type", input.type(), "count", input.count()));
        if (input.title() != null) body.put("title", input.title());
        return json.writeValueAsString(body);
    }

    private String generationPath() { return "/api/v1/subjects/" + subject + "/activity-generation"; }

    @ParameterizedTest @ValueSource(ints={5, 10, 15, 0})
    void studentDirectGenerationPublishesEvaluatesAndReplaysWithoutReturningTheBank(int count) throws Exception {
        if (count == 0) fixture("crossword");
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId()), fixture.type(), null,
                count == 0 ? fixture.count() : count, null, null, null);
        doAnswer(call -> completeResponse(call.getArgument(0))).when(provider).generate(any());
        String body = generationBody(input);
        String receipt = generationPath() + "/" + input.requestId();
        mvc.perform(get(receipt).header("Authorization", "Bearer " + token)).andExpect(status().isNotFound());

        var first = mvc.perform(post(generationPath()).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isCreated())
                .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
        String resultBody = first.getContentAsString();
        var view = json.readTree(resultBody);
        var id = UUID.fromString(view.path("activityId").asText());
        assertThat(view.at(count == 0 ? "/content/clues" : "/content/questions").size()).isEqualTo(input.count());
        assertThat(resultBody).doesNotContain("correctOptionId", "correctOptionIndex", "explanation", "quote", "placements", "answer", "draft");
        assertThat(view.path("title").asText()).isEqualTo("H5D pruebas - " + (count == 0 ? "Crucigrama 1" : "Quiz 1"));

        mvc.perform(post(generationPath()).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk())
                .andExpect(content().json(resultBody));
        mvc.perform(get(receipt).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(content().json(resultBody));
        mvc.perform(get(receipt).header("Authorization", "Bearer " + foreignToken)).andExpect(status().isForbidden());
        mvc.perform(get(first.getHeader("Location") + "/submissions/" + UUID.randomUUID())
                .header("Authorization", "Bearer " + token)).andExpect(status().isNotFound());
        for (var operation : List.of(get(path(input.requestId())), put(path(input.requestId())),
                post(path(input.requestId()) + "/publish"), post(generationPath().replace("activity-generation", "activity-drafts")),
                post(generationPath().replace("activity-generation", "activities")))) {
            mvc.perform(operation.header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isForbidden());
        }
        assertThat(db.queryForObject("SELECT publication_mode FROM academic_drafts WHERE id=?", String.class, input.requestId().toString())).isEqualTo("AUTOMATIC");
        assertThat(db.queryForObject("SELECT review_confirmed FROM academic_drafts WHERE id=?", Boolean.class, input.requestId().toString())).isFalse();
        assertThat(activities.list(owner, subject, null, 20)).hasSize(1);
        verify(provider, times(1)).generate(any());

        var bank = drafts.find(input.requestId(), false).orElseThrow().response().draft();
        var answers = new HashMap<String, String>();
        bank.questions().forEach(q -> answers.put(q.id(), q.correctOptionId()));
        bank.words().forEach(w -> answers.put(w.id(), w.answer()));
        String attemptBody = json.writeValueAsString(Map.of("answers", answers, "idempotencyKey", UUID.randomUUID(), "durationMs", 2000));
        var result = mvc.perform(post(first.getHeader("Location") + "/submissions").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(attemptBody)).andExpect(status().isOk())
                .andExpect(jsonPath("$.percentage").value(100)).andExpect(jsonPath("$.items[0].expected").isString())
                .andReturn().getResponse().getContentAsString();
        var evaluation = json.readTree(result);
        assertThat(evaluation.path("items").get(0).path("rationale").asText()).containsIgnoringCase(count == 0 ? "fuente identifica" : "Sol");
        assertThat(activities.result(owner, id, UUID.fromString(evaluation.path("attemptId").asText())).percentage()).isEqualTo(100);
    }

    @Test void invalidOutputAndTimeoutDoNotPublishOrConsumeNumberAndTheSameRequestRecovers() throws Exception {
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId()), fixture.type(), null, 5, null, null, "Repaso propio");
        doAnswer(call -> echo(call.getArgument(0)))
                .doThrow(new DraftGenerationException(504, "GENERATION_TIMEOUT"))
                .doAnswer(call -> completeResponse(call.getArgument(0))).when(provider).generate(any());
        var post = post(generationPath()).header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(generationBody(input));
        mvc.perform(post).andExpect(status().isBadGateway()).andExpect(jsonPath("$.code").value("GENERATOR_CONTRACT_INVALID"));
        mvc.perform(post).andExpect(status().isGatewayTimeout()).andExpect(jsonPath("$.code").value("GENERATION_TIMEOUT"));
        assertThat(drafts.find(input.requestId(), false)).isEmpty();
        assertThat(activities.list(owner, subject, null, 20)).isEmpty();
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.QUIZ)).endsWith("Quiz 1");
        mvc.perform(post).andExpect(status().isCreated()).andExpect(jsonPath("$.title").value("Repaso propio"));
        mvc.perform(post).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Repaso propio"));
        assertThat(service.suggestedTitle(owner, subject, ActivityFamily.QUIZ)).endsWith("Quiz 2");
        verify(provider, times(3)).generate(argThat(request -> request.requestId().equals(input.requestId())));
    }

    @Test void administrativeRolesHaveNoStudentGenerationOrDraftAccess() throws Exception {
        var privateDraft = create();
        var input = new Generation(UUID.randomUUID(), List.of(fixture.documentId()), fixture.type(), null, 5, null, null, null);
        var role = db.queryForObject("SELECT role_name FROM user_access WHERE user_id=?", String.class, owner.toString());
        assertThat(role).isEqualTo("USER");
        var now = Instant.now().minusSeconds(1);
        // Synthetic privileged fixture exercises Spring after the existing MFA/session validation.
        db.update("INSERT INTO mfa_credentials(user_id,active_secret) VALUES (?,?)", owner.toString(), "synthetic-test-factor");
        db.update("UPDATE user_sessions SET authentication_level='MFA',mfa_verified_at=?,mfa_expires_at=? WHERE user_id=?",
                java.sql.Timestamp.from(now), java.sql.Timestamp.from(now.plusSeconds(60)), owner.toString());
        for (String elevated : List.of("ADMIN", "SUPERADMIN")) {
            db.update("UPDATE user_access SET role_name=? WHERE user_id=?", elevated, owner.toString());
            code(() -> service.generateAndPublish(owner, subject, input), "FORBIDDEN");
            mvc.perform(get(path(privateDraft.draftId())).header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
            mvc.perform(post(generationPath()).header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON).content(generationBody(input)))
                    .andExpect(status().isForbidden());
            mvc.perform(get("/api/v1/admin/overview").header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk());
        }
        verifyNoInteractions(provider);
    }

    private static Response completeResponse(Request request) {
        var original = echo(request);
        if (request.type() == ActivityFamily.CROSSWORD) return original;
        var template = original.draft().questions().getFirst();
        var questions = java.util.stream.IntStream.rangeClosed(1, request.count())
                .mapToObj(number -> new Question("q" + number, template.prompt() + " Caso " + number,
                        template.options(), template.correctOptionId(), template.topic(), template.source(), template.explanation()))
                .toList();
        return new Response(original.schemaVersion(), original.requestId(), original.documentId(), original.extractionVersion(),
                original.type(), original.topic(), original.count(), original.status(), original.generatorVersion(),
                new Bank(false, questions, List.of()), original.warnings(), original.quality());
    }
    @Test void recordsCommittedDraftsForSecondJvmAndDatabaseRestart() throws Exception {
        String directory = System.getenv("H5D_TEST_EVIDENCE_DIR");
        Assumptions.assumeTrue(directory != null && !directory.isBlank(), "Explicit real-store restart run only");
        var pending = create(); var published = create(); var key = UUID.randomUUID();
        var saved = service.publish(owner, published.draftId(), 1, true, key).activity();
        Path root = Path.of(directory); Files.createDirectories(root);
        Files.writeString(root.resolve("restart.json"), json.writeValueAsString(Map.of("owner", owner, "pending", pending.draftId(), "published", published.draftId(),
                "activity", saved.activityId(), "key", key, "expiresAt", pending.expiresAt(), "fingerprint", drafts.find(pending.draftId(), false).orElseThrow().extractionFingerprint())));
    }
    @Test void privateSolutionsCitationsBearerAndRejectedCredentialsStayOutOfLogs(CapturedOutput output) throws Exception {
        var view = create(); var q = view.draft().questions().getFirst(); String secret = "H5D_PRIVATE_SENTINEL_FOR_LOG_TEST";
        var bank = new Bank(false, List.of(new Question(q.id(), q.prompt(), q.options(), q.correctOptionId(), q.topic(), q.source(), secret)), List.of());
        service.revise(owner, view.draftId(), 1, bank);
        mvc.perform(put(path(view.draftId())).header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("draftRevision", 1, "draft", bank)))).andExpect(status().isForbidden());
        mvc.perform(get(path(view.draftId())).header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
        mvc.perform(post(path(view.draftId()) + "/publish").header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("draftRevision", 2, "reviewConfirmed", true, "idempotencyKey", UUID.randomUUID(), "serviceToken", secret))))
                .andExpect(status().isForbidden());
        assertThat(output.getAll()).doesNotContain(secret, q.source().quote(), token);
    }
}
