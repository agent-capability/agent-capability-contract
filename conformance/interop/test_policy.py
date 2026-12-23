"""Independent checks through the Python component's JSON interface."""

import json
from pathlib import Path
import subprocess
import sys
import unittest


POLICY = Path(__file__).with_name("policy.py")
BASE = {"version": 1, "enabled": True, "scope": "archive.export"}


def request(kind, fields=None, **inputs):
    return {"kind": kind, "input": {"declaration": {**BASE, **(fields or {})}, **inputs}}


def approval(rules, args, required=False):
    schema = {"type": "object", "required": ["tags"], "additionalProperties": False,
              "properties": {
                  "tags": {"type": "array", "minItems": 1, "maxItems": 2, "items": {}},
                  "limit": {"type": ["integer", "null"], "minimum": 0, "maximum": 8},
                  "source": {"type": "object", "properties": {
                      "name": {"type": "string", "minLength": 2, "enum": ["ab", "c"]}}}}}
    return request("approval", {"approval": {"when": rules, "required": required}},
                   parameter_schema=schema, args=args)


class PolicyTest(unittest.TestCase):
    def call(self, requests, error=None):
        proc = subprocess.run([sys.executable, "-I", str(POLICY)], input=json.dumps(requests),
                              capture_output=True, text=True, timeout=5)
        if error:
            self.assertNotEqual(proc.returncode, 0)
            self.assertEqual(proc.stdout, "")
            self.assertIn(error, proc.stderr)
            return
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(proc.stderr, "")
        return json.loads(proc.stdout)

    def test_structure_and_explicit_runtime_context(self):
        self.assertEqual(self.call([
            request("declaration", {"custom": {"enabled": False}}),
            request("declaration", {"version": 3}),
            request("declaration", {"version": True}),
            request("declaration", {"execution": {"rate_limit": {"count": 1, "window": "0h"}}}),
            request("exposure", {"subject": {"required": True}}, scope_allowed=True, trusted_subject=False),
            request("risk-default", {"execution": {"readonly": False}}, http_method="GET"),
            request("risk-default", http_method="get"),
            request("audit-hint", {"audit": {"sensitive": True}}),
        ]), [{"valid": True}, {"valid": False, "diagnostic": "unsupported_version"},
             {"valid": False, "diagnostic": "invalid_declaration"},
             {"valid": False, "diagnostic": "invalid_declaration"},
             {"exposed": False}, {"effective_risk": "medium"}, {"effective_risk": "low"},
             {"audit_sensitive": True}])

    def test_partial_comparisons_are_order_independent(self):
        threshold = {"param": "limit", "op": ">=", "value": 2}
        present = {"param": "source.name", "op": "exists"}
        member = {"param": "limit", "op": "in", "value": [None, 6]}
        args = {"tags": [0], "source": {"name": "ab"}}
        results = self.call([
            approval([threshold, present], args), approval([present, threshold], args),
            approval([threshold], args), approval([member], args),
            approval([member], {**args, "limit": None}), approval([threshold], {**args, "limit": None}),
            approval([present], {"tags": [False]}), approval([threshold], args, required=True),
        ])
        self.assertEqual([r["decision"] for r in results], [
            "approval_required", "approval_required", "indeterminate", "indeterminate",
            "approval_required", "indeterminate", "no_approval_intent", "approval_required"])

    def test_strict_equality_and_argument_validation(self):
        match = {"param": "tags", "op": "contains", "value": {"codes": [1]}}
        results = self.call([approval([match], {"tags": [{"codes": [v]}]}) for v in (True, 1.0)])
        self.assertEqual(results, [{"decision": "no_approval_intent"}, {"decision": "approval_required"}])
        invalid = [{}, {"tags": []}, {"tags": [1, 2, 3]}, {"tags": [0], "extra": 1},
                   {"tags": [1], "source": {"name": "c"}}, {"tags": [1], "source": {"name": "xyz"}}]
        invalid += [{"tags": [0], "limit": v} for v in (False, 1.1, "1", -1, 9)]
        self.assertEqual(self.call([approval([], args, required=True) for args in invalid]),
                         [{"decision": "reject_invalid_arguments"}] * len(invalid))

    def test_closed_request_and_schema_subset(self):
        for key in ("id", "expected"):
            self.call([{**request("declaration"), key: {}}], "only kind and input")
        self.call([request("exposure", scope_allowed=True)], "explicit")
        self.call([request("declaration", expected={})], "invalid input")
        self.call([request("declaration", {"ignored": float("inf")})], "non-finite")
        bad = approval([], {"tags": [1]}, required=True)
        bad["input"]["parameter_schema"]["properties"]["source"]["oneOf"] = []
        self.call([request("declaration"), bad], "unsupported parameter schema")


if __name__ == "__main__":
    unittest.main()
