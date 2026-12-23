"""Offline ACC policy component. Read only bound requests from standard input."""

import json
import operator
import re
import sys
from decimal import Decimal, InvalidOperation


ORDER = {">": operator.gt, ">=": operator.ge, "<": operator.lt, "<=": operator.le}
MISSING = object()


def number(value):
    return type(value) is int or isinstance(value, Decimal) and value.is_finite()


def integer(value):
    return type(value) is int or number(value) and value == value.to_integral_value()


def equal(left, right):
    """JSON equality, including nested values where Python would equate True and 1."""
    if type(left) is not type(right):
        return number(left) and number(right) and left == right
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(equal(left[k], right[k]) for k in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(equal(a, b) for a, b in zip(left, right))
    return left == right


def text(value, limit):
    return isinstance(value, str) and len(value) <= limit


def valid_rule(rule):
    if not isinstance(rule, dict) or not text(rule.get("label", ""), 300):
        return False
    path, op = rule.get("param"), rule.get("op")
    if not isinstance(path, str) or not all(path.split(".")) or not isinstance(op, str):
        return False
    if op == "exists":
        return True
    if "value" not in rule:
        return False
    if op in ORDER:
        return number(rule["value"])
    if op == "in":
        return isinstance(rule["value"], list)
    return op in ("==", "!=", "contains")


def valid_declaration(d):
    if not isinstance(d, dict) or not integer(d.get("version")) or d["version"] != 1:
        return False
    scope = d.get("scope")
    if not isinstance(scope, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,159}", scope):
        return False
    groups = ("risk", "subject", "approval", "audit", "execution", "guidance")
    if not all(isinstance(d.get(key, {}), dict) for key in groups):
        return False
    risk, subject, approval, audit, execution, guidance = (d.get(key, {}) for key in groups)
    flags = (d.get("enabled"), subject.get("required", False), approval.get("required", False),
             audit.get("sensitive", False), execution.get("readonly", False),
             execution.get("idempotent", False))
    if not all(type(flag) is bool for flag in flags):
        return False
    if risk.get("level", "medium") not in ("low", "medium", "high"):
        return False
    rules = approval.get("when", [])
    if not text(approval.get("prompt", ""), 500):
        return False
    if not isinstance(rules, list) or not all(map(valid_rule, rules)):
        return False
    timeout = execution.get("timeout_ms", 1)
    if not integer(timeout) or not 1 <= timeout <= 600000:
        return False
    if "rate_limit" in execution:
        rate = execution["rate_limit"]
        if not isinstance(rate, dict) or not integer(rate.get("count")) or rate["count"] < 1:
            return False
        window = rate.get("window")
        if not isinstance(window, str) or not re.fullmatch(r"[1-9][0-9]*[smhd]", window):
            return False
    examples, context = guidance.get("examples", []), guidance.get("context", [])
    return (text(guidance.get("when_to_use", ""), 2000) and text(guidance.get("returns", ""), 2000)
            and isinstance(examples, list) and all(isinstance(v, dict) for v in examples)
            and isinstance(context, list) and all(text(v, 120) and v for v in context))


# A closed subset for already resolved parameter schemas. Inspect unused branches too.
TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None)}
LENGTHS = {"minLength", "maxLength", "minItems", "maxItems"}
KEYS = LENGTHS | {"type", "enum", "properties", "required", "items", "additionalProperties",
                  "minimum", "maximum", "description", "title", "example", "examples", "default"}


def types(schema):
    names = schema.get("type", [])
    return [names] if isinstance(names, str) else names


def check_schema(schema):
    if not isinstance(schema, dict) or schema.keys() - KEYS:
        raise ValueError("unsupported parameter schema")
    names, fields = types(schema), schema.get("properties", {})
    required = schema.get("required", [])
    if "type" in schema and (not isinstance(names, list) or not names
                             or not all(isinstance(t, str) for t in names)
                             or len(names) != len(set(names))
                             or set(names) - TYPES.keys() - {"number", "integer"}):
        raise ValueError("invalid or unsupported parameter type")
    if not isinstance(fields, dict) or type(schema.get("additionalProperties", True)) is not bool:
        raise ValueError("invalid or unsupported object schema")
    if (not isinstance(required, list) or not all(isinstance(k, str) for k in required)
            or len(required) != len(set(required))):
        raise ValueError("invalid required properties")
    if "enum" in schema and (not isinstance(schema["enum"], list) or not schema["enum"]):
        raise ValueError("invalid parameter enumeration")
    if not all(integer(schema[k]) and schema[k] >= 0 for k in LENGTHS & schema.keys()):
        raise ValueError("invalid length constraint")
    if not all(number(schema[k]) for k in ("minimum", "maximum") if k in schema):
        raise ValueError("invalid numeric constraint")
    for child in fields.values():
        check_schema(child)
    if "items" in schema:
        check_schema(schema["items"])


def matches_type(value, name):
    if name == "number":
        return number(value)
    if name == "integer":
        return integer(value)
    return type(value) is TYPES[name]


def accepts(schema, value):
    if "type" in schema and not any(matches_type(value, t) for t in types(schema)):
        return False
    if "enum" in schema and not any(equal(value, option) for option in schema["enum"]):
        return False
    if isinstance(value, dict):
        fields = schema.get("properties", {})
        if not schema.get("additionalProperties", True) and value.keys() - fields.keys():
            return False
        return (all(k in value for k in schema.get("required", []))
                and all(accepts(fields[k], value[k]) for k in fields.keys() & value.keys()))
    if isinstance(value, list):
        return (schema.get("minItems", 0) <= len(value) <= schema.get("maxItems", len(value))
                and ("items" not in schema or all(accepts(schema["items"], v) for v in value)))
    if isinstance(value, str):
        return schema.get("minLength", 0) <= len(value) <= schema.get("maxLength", len(value))
    if number(value):
        return schema.get("minimum", value) <= value <= schema.get("maximum", value)
    return True


def check_target(schema, rule):
    for key in rule["param"].split("."):
        schema = schema.get("properties", {}).get(key)
        if schema is None:
            raise ValueError("unresolved condition target")
    concrete = set(types(schema)) - {"null"}
    if rule["op"] in ORDER and not (concrete and concrete <= {"integer", "number"}):
        raise ValueError("invalid numeric condition target")
    if rule["op"] == "contains":
        if not concrete or concrete - {"string", "array"}:
            raise ValueError("invalid containment target")
        if "string" in concrete and not isinstance(rule["value"], str):
            raise ValueError("invalid substring operand")


def compare(rule, args):
    """Return True, False, or None for an unresolved draft comparison."""
    actual = args
    for key in rule["param"].split("."):
        actual = actual.get(key, MISSING) if isinstance(actual, dict) else MISSING
    op = rule["op"]
    if op == "exists":
        return actual is not MISSING and actual is not None
    if actual is MISSING:
        return None
    operand = rule["value"]
    if op in ("==", "!="):
        return equal(actual, operand) == (op == "==")
    if op == "in":
        return any(equal(actual, item) for item in operand)
    if actual is None:
        return None
    if op == "contains":
        if isinstance(actual, str):
            return operand in actual
        return any(equal(item, operand) for item in actual)
    return ORDER[op](actual, operand)


def approval_decision(approval, schema, args):
    check_schema(schema)
    rules = approval.get("when", [])
    for rule in rules:
        check_target(schema, rule)
    if not accepts(schema, args):
        return "reject_invalid_arguments"
    results = [compare(rule, args) for rule in rules]
    if approval.get("required") or any(results):
        return "approval_required"
    return "indeterminate" if None in results else "no_approval_intent"


INPUTS = {"declaration": dict, "http_method": str, "scope_allowed": bool,
          "trusted_subject": bool, "parameter_schema": dict, "args": dict}


def evaluate(request):
    if not isinstance(request, dict) or request.keys() != {"kind", "input"}:
        raise ValueError("expected only kind and input")
    kind, data = request["kind"], request["input"]
    if (not isinstance(data, dict) or "declaration" not in data
            or any(k not in INPUTS or type(v) is not INPUTS[k] for k, v in data.items())):
        raise ValueError("invalid input")
    d = data["declaration"]
    valid = valid_declaration(d)
    if kind == "declaration":
        if valid:
            return {"valid": True}
        version = d.get("version")
        code = "unsupported_version" if integer(version) and version != 1 else "invalid_declaration"
        return {"valid": False, "diagnostic": code}
    if kind == "exposure":
        if not {"scope_allowed", "trusted_subject"} <= data.keys():
            raise ValueError("exposure requires explicit policy and subject signals")
        exposed = (valid and d["enabled"] and data["scope_allowed"]
                   and (not d.get("subject", {}).get("required") or data["trusted_subject"]))
        return {"exposed": exposed}
    if not valid:
        raise ValueError("invalid bound declaration")
    if kind == "approval":
        if not {"parameter_schema", "args"} <= data.keys():
            raise ValueError("approval requires a parameter schema and arguments")
        decision = approval_decision(d.get("approval", {}), data["parameter_schema"], data["args"])
        return {"decision": decision}
    if kind == "risk-default":
        readonly = d.get("execution", {}).get("readonly", data.get("http_method", "").upper() == "GET")
        return {"effective_risk": d.get("risk", {}).get("level", "low" if readonly else "medium")}
    if kind == "audit-hint":
        return {"audit_sensitive": d.get("audit", {}).get("sensitive", False)}
    raise ValueError("unknown policy request")


def reject_constant(_):
    raise ValueError("non-finite JSON number")


if __name__ == "__main__":
    try:
        requests = json.load(sys.stdin, parse_float=Decimal, parse_constant=reject_constant)
        if not isinstance(requests, list):
            raise ValueError("expected a request array")
        json.dump([evaluate(request) for request in requests], sys.stdout)
    except (InvalidOperation, RecursionError, UnicodeError, json.JSONDecodeError):
        sys.exit("invalid JSON input")
    except ValueError as error:
        sys.exit(str(error))
