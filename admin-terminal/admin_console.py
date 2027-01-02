#!/usr/bin/env python3
"""Local owner-admin settings workbench. Changes only this sandbox's JSON config."""
import argparse, json, os
from datetime import datetime, timezone
from pathlib import Path
BASE = Path(__file__).resolve().parent
CONFIG = BASE / "config" / "admin-settings.json"
AUDIT = BASE / "audit" / "settings-audit.jsonl"
ALLOWED = {"max_user_vms": int, "default_vcpu": int, "default_memory_mb": int,
           "session_timeout_minutes": int, "maintenance_mode": bool,
           "allow_new_requests": bool, "app_name": str}
def load(): return json.loads(CONFIG.read_text())
def validate(key, value):
    kind = ALLOWED.get(key)
    if not kind: raise ValueError(f"Setting is not editable: {key}")
    if kind is bool:
        if value.lower() not in ("true", "false"): raise ValueError(f"{key} must be true or false")
        result = value.lower() == "true"
    elif kind is int: result = int(value)
    else:
        result = value.strip()
        if not result: raise ValueError(f"{key} cannot be empty")
    limits = {"max_user_vms": (0,100), "default_vcpu": (1,8),
              "default_memory_mb": (2048,16384), "session_timeout_minutes": (5,180)}
    if key in limits and not limits[key][0] <= result <= limits[key][1]:
        lo,hi=limits[key]; raise ValueError(f"{key} must be between {lo} and {hi}")
    return result
def show(): print(json.dumps(load(), indent=2))
def set_value(key, raw):
    data=load(); old=data.get(key); new=validate(key,raw); data[key]=new
    tmp=C¶»§q«^