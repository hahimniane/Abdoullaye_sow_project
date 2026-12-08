"""Ice breakers on the Laawol WhatsApp number (the tap-to-start prompts).

    python3 ops/whatsapp/ice_breakers.py show
    python3 ops/whatsapp/ice_breakers.py set [--no-welcome]

Tapping a prompt sends its text as the customer's message, and
openRequest() in whatsapp_package_flow.js opens the Send a package form for
both ("send a package", "envoyer un colis": emoji and case are ignored).
The "/" commands do the same ("/send" folds to "send"). The welcome
(request_welcome, docs/WHATSAPP_START.md) answers someone opening the chat
for the first time with the form button. Only deploy the server first:
an old server ignores request_welcome.
Tokens come from Secret Manager (as in package_flow.py) and are never
printed.
"""
import json
import subprocess
import sys
import urllib.error
import urllib.request

PROJECT = "laawol-a855a"
GRAPH = "https://graph.facebook.com/v21.0"
GCLOUD = "/opt/homebrew/bin/gcloud"
# No emoji: Meta stores a 4-byte emoji in a prompt as U+FFFD ("�"), seen
# 2026-12-06.
PROMPTS = ["Send a package", "Envoyer un colis"]
COMMANDS = [
    {"command_name": "send", "command_description": "Send a package"},
    {"command_name": "envoyer", "command_description": "Envoyer un colis"},
]


def secret(name):
    return subprocess.check_output([GCLOUD, "secrets", "versions", "access",
                                    "latest", "--secret", name,
                                    "--project", PROJECT]).decode().strip()


def call(method, path, data=None):
    headers = {"Authorization": "Bearer " + secret("WHATSAPP_ACCESS_TOKEN")}
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{GRAPH}/{path}", data=body,
                                 headers=headers, method=method)
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as error:
        return {"error": json.loads(error.read().decode() or "{}")}


def phone_id():
    return secret("WHATSAPP_PHONE_NUMBER_ID")


def cmd_show():
    print(json.dumps(call("GET", f"{phone_id()}?fields=conversational_automation"),
                     indent=2, ensure_ascii=False))


def cmd_set(no_welcome):
    data = {"prompts": PROMPTS, "commands": COMMANDS,
            "enable_welcome_message": not no_welcome}
    print(json.dumps(call("POST", f"{phone_id()}/conversational_automation",
                          data), indent=2, ensure_ascii=False))
    print("now:")
    cmd_show()


def main(argv):
    if argv[:1] == ["show"]:
        return cmd_show()
    if argv[:1] == ["set"]:
        return cmd_set("--no-welcome" in argv[1:])
    sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
