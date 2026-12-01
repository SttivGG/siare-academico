import unittest

from app.ml.contracts import parse_attempts
from app.ml.inference.inference_service import LearningInferenceService


class LearningGroupingTests(unittest.TestCase):
    def test_grouping_matches_individual_analysis(self):
        attempts = parse_attempts([
            {"activityId": f"00000000-0000-4000-8000-{index:012d}", "topicId": topic,
             "correct": index % 2 == 0, "score": 4 if index % 2 == 0 else 1, "maxScore": 5,
             "occurredAt": f"2026-11-{index:02d}T10:30:00Z"}
            for topic in ("fracciones", "algebra", "geometria") for index in range(1, 6)
        ])
        service = LearningInferenceService()
        self.assertEqual(service.evidence(attempts), [
            service.analyze_topic(topic, [item for item in attempts if item.topic_id == topic])
            for topic in ("algebra", "fracciones", "geometria")
        ])
