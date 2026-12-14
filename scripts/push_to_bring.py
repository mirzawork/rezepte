#!/usr/bin/env python3
"""
Push selected shopping list items directly into the user's Bring! shopping list.
Triggered via GitHub Actions workflow_dispatch from the GitHub Pages Rezepte app.
Requires secrets: BRING_EMAIL, BRING_PASSWORD (optional: BRING_LIST_NAME).
"""

import asyncio
import json
import os
import sys
import uuid

import aiohttp
from bring_api import Bring, BringItemOperation


async def push_items(email: str, password: str, list_name: str, items: list[dict]):
    async with aiohttp.ClientSession() as session:
        bring = Bring(session, email, password)
        await bring.login()
        lists_resp = await bring.load_lists()
        lists = lists_resp.get("lists") if isinstance(lists_resp, dict) else getattr(lists_resp, "lists", [])
        if not lists:
            raise RuntimeError("No Bring! shopping lists found on this account.")

        target = None
        if list_name:
            low_target = list_name.strip().lower()
            for lst in lists:
                name = lst.get("name") if isinstance(lst, dict) else getattr(lst, "name", "")
                if name.strip().lower() == low_target:
                    target = lst
                    break
        if target is None:
            target = lists[0]

        list_uuid = target.get("listUuid") if isinstance(target, dict) else getattr(target, "listUuid", "")
        chosen_name = target.get("name") if isinstance(target, dict) else getattr(target, "name", "Standard")

        batch = []
        for entry in items:
            item_id = str(entry.get("name") or "").strip()
            spec = str(entry.get("spec") or "").strip()
            if not item_id:
                continue
            payload = {"itemId": item_id, "uuid": str(uuid.uuid4())}
            if spec:
                payload["spec"] = spec
            batch.append(payload)

        if not batch:
            print("No valid items to add.")
            return

        await bring.batch_update_list(list_uuid, batch, BringItemOperation.ADD)
        print(f"Successfully added {len(batch)} item(s) to Bring! list '{chosen_name}'.")


def main():
    email = os.environ.get("BRING_EMAIL", "").strip()
    password = os.environ.get("BRING_PASSWORD", "").strip()
    list_name = os.environ.get("BRING_LIST_NAME", "").strip()
    raw_items = os.environ.get("BRING_ITEMS_JSON", "").strip()

    if not email or not password:
        print("ERROR: BRING_EMAIL or BRING_PASSWORD secret is not configured in mirzawork/rezepte-inbox.", file=sys.stderr)
        sys.exit(1)

    if not raw_items:
        print("ERROR: BRING_ITEMS_JSON input is empty.", file=sys.stderr)
        sys.exit(1)

    try:
        items = json.loads(raw_items)
        if not isinstance(items, list):
            raise ValueError("Expected JSON list")
    except Exception as e:
        print(f"ERROR parsing BRING_ITEMS_JSON: {e}", file=sys.stderr)
        sys.exit(1)

    asyncio.run(push_items(email, password, list_name, items))


if __name__ == "__main__":
    main()
