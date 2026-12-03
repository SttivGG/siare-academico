import json
import unittest
from io import BytesIO
from uuid import uuid4

from app import create_app
from app.models.health import HealthModel


class LearningApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(HealthModel({"mongo": lambda: True, "redis": lambda: True}))
        self.app.config.update(TESTING=True, LEARNING_SERVICE_TOKEN="a" * 32)
        self.client = self.app.test_client()
        self.path = "/internal/v1/learning/analyses"
        self.request_id = str(uuid4())
        self.headers = {"Authorization": "Bearer " + "a" * 32, "X-Request-Id": self.request_id}

    def observation(self, topic, score):
        return {"attemptId": str(uuid4()), "topicId": topic, "score": score,
                "durationMs": 100, "occurredAt": "2026-11-18T18:00:00.123456789-05:00"}

    def payload(self, observations=None):
        return {"schemaVersion": 1, "requestId": self.request_id, "studentId": str(uuid4()),
                "subjectId": str(uuid4()), "modelVersion": "baseline-error-rate-v1",
                "maxRecommendations": 10, "observations": observations if observations is not None else
                [self.observation("quiz", 0.7) for _ in range(5)]}

    def send(self, payload):
        return self.client.post(self.path, json=payload, headers=self.headers)

    def test_per_topic_evidence_and_actions(self):
        examples = {"good": [0.7] * 5, "bad": [0] * 5, "mixed": [1, 1, 1, 0, 0], "new": [0]}
        observations = [self.observation(topic, score) for topic, scores in examples.items() for score in scores]
        response = self.send(self.payload(observations))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["requestId"], self.request_id)
        self.assertEqual(response.headers["X-Request-Id"], self.request_id)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        results = {item["topicId"]: item for item in response.json["difficulties"]}
        recommendations = {item["topicId"]: item for item in response.json["recommendations"]}
        for topic, status, difficulty, action in [
            ("good", "SATISFACTORY", 0, "MAINTAIN_LEVEL"),
            ("bad", "OBSERVED_DIFFICULTY", 1, "PRACTICE_TOPIC"),
            ("mixed", "OBSERVED_DIFFICULTY", 0.4, "REVIEW_TOPIC"),
            ("new", "INSUFFICIENT_EVIDENCE", None, "COLLECT_EVIDENCE"),
        ]:
            self.assertEqual(results[topic]["status"], status)
            self.assertEqual(results[topic]["difficultyScore"], difficulty)
            self.assertEqual(recommendations[topic]["action"], action)
            self.assertEqual(recommendations[topic]["observationCount"], len(examples[topic]))
            self.assertTrue(recommendations[topic]["explanation"])
        self.assertFalse(response.json["insufficientEvidence"])

    def test_empty_and_insufficient(self):
        for observations, expected in [([], 422), ([self.observation("new", 0)], 200)]:
            response = self.send(self.payload(observations))
            self.assertEqual(response.status_code, expected)
            self.assertTrue(response.json["insufficientEvidence"])

    def test_non_finite_booleans_and_invalid_observations(self):
        for field, value in [("score", v) for v in [float("nan"), float("inf"), -float("inf"), True, "0.7", 2]] + [
            ("durationMs", True), ("durationMs", 0.1), ("durationMs", -1), ("durationMs", 86400001),
            ("occurredAt", "2026-11-18T21:00:00"), ("occurredAt", "0001-01-01T00:00:00+23:00"),
            ("attemptId", "1"), ("topicId", "personal name"), ("extra", True),
        ]:
            with self.subTest(field=field, value=value):
                observation = self.observation("topic", 0)
                observation[field] = value
                raw = json.dumps(self.payload([observation]))
                self.assertEqual(self.client.post(self.path, data=raw, content_type="application/json",
                                                  headers=self.headers).status_code, 400)
        raw = json.dumps(self.payload()).replace('"score": 0.7', '"score": 1e9999', 1)
        self.assertEqual(self.client.post(self.path, data=raw, content_type="application/json",
                                          headers=self.headers).status_code, 400)

    def test_duplicates_and_invalid_request(self):
        observation = self.observation("topic", 0)
        self.assertEqual(self.send(self.payload([observation, {**observation, "topicId": "other"}])).status_code, 400)
        for field, value, status in [("schemaVersion", True, 400), ("schemaVersion", 1.0, 400),
                                     ("schemaVersion", 2, 400), ("maxRecommendations", True, 400),
                                     ("modelVersion", False, 400), ("modelVersion", "ml-v1", 503),
                                     ("studentId", "1", 400), ("requestId", str(uuid4()), 400),
                                     ("extra", 1, 400)]:
            self.assertEqual(self.send({**self.payload(), field: value}).status_code, status)
        duplicate_key = json.dumps(self.payload()).replace('"schemaVersion": 1', '"schemaVersion": 1, "schemaVersion": 1')
        self.assertEqual(self.client.post(self.path, data=duplicate_key, content_type="application/json",
                                          headers=self.headers).status_code, 400)

    def test_token_and_limits(self):
        self.assertEqual(self.client.post(self.path, json=self.payload(), headers={
            **self.headers, "Authorization": "Bearer " + "b" * 32}).status_code, 401)
        self.app.config["LEARNING_MAX_OBSERVATIONS"] = 4
        self.assertEqual(self.send(self.payload()).status_code, 400)
        self.app.config["LEARNING_MAX_BYTES"] = 1024
        body = b" " * 1500
        self.assertEqual(self.client.post(self.path, data=body, content_type="application/json",
                                          headers=self.headers).status_code, 413)
        response = self.client.post(self.path, content_type="application/json", headers=self.headers,
                                    environ_overrides={"wsgi.input": BytesIO(body), "CONTENT_LENGTH": "",
                                                       "wsgi.input_terminated": True})
        self.assertEqual(response.status_code, 413)

    def test_configurable_threshold_and_minimum(self):
        self.app.config.update(LEARNING_MIN_TOPIC_OBSERVATIONS=2, LEARNING_SUCCESS_SCORE=0.8)
        result = self.send(self.payload([self.observation("topic", 0.7) for _ in range(2)])).json
        self.assertEqual(result["minimumObservations"], 2)
        self.assertEqual(result["successThreshold"], 0.8)
        self.assertEqual(result["difficulties"][0]["difficultyScore"], 1.0)
