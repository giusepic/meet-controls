// Plugin-side mirror of the wire contract with the Meet Controls extension.
// Pinned by protocol.test.ts against a byte-identical copy of the extension's
// protocol-examples.json. Copied, never imported, from chrome-extension/.

export const DEFAULT_PORT = 2395;
export const PROTOCOL = 1;

export const CONTROLS = ["mic", "camera", "hand", "chat", "people", "leave", "react", "fullscreen"] as const;
export const TOGGLE_STATES = ["mic", "camera", "hand"] as const;

export type Control = (typeof CONTROLS)[number];
export type ToggleState = "on" | "off" | "unknown";

export type MeetState = {
	inCall: boolean;
	mic: ToggleState;
	camera: ToggleState;
	hand: ToggleState;
	missing: Control[];
};

export type Command = { control: Control; op?: "toggle" | "on" | "off"; emoji?: string };

export type CommandResult =
	| { ok: true }
	| { ok: false; reason: "not-found" | "no-meeting" | "bad-command" | "timeout" | "no-extension" | "outdated" };

export type ExtensionMessage =
	| { type: "hello"; protocol: number; extensionVersion: string }
	| ({ type: "state" } & MeetState)
	| { type: "result"; id: number; ok: true }
	| { type: "result"; id: number; ok: false; reason: "not-found" | "no-meeting" | "bad-command" }
	| { type: "ping" };

const STATE_VALUES: readonly string[] = ["on", "off", "unknown"];
const REASONS: readonly string[] = ["not-found", "no-meeting", "bad-command"];
const CONTROL_LIST: readonly string[] = CONTROLS;

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isPositiveInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) > 0;

/** Parse and validate one message from the extension. Returns null when it is malformed. */
export function parseExtensionMessage(raw: string): ExtensionMessage | null {
	let obj: unknown;
	try {
		obj = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isObject(obj)) return null;
	switch (obj.type) {
		case "hello":
			if (!Number.isInteger(obj.protocol) || typeof obj.extensionVersion !== "string") return null;
			return obj as ExtensionMessage;
		case "state": {
			if (typeof obj.inCall !== "boolean") return null;
			for (const k of TOGGLE_STATES) {
				if (typeof obj[k] !== "string" || !STATE_VALUES.includes(obj[k])) return null;
			}
			if (!Array.isArray(obj.missing) || !obj.missing.every((c) => typeof c === "string" && CONTROL_LIST.includes(c))) return null;
			return obj as ExtensionMessage;
		}
		case "result":
			if (!isPositiveInt(obj.id) || typeof obj.ok !== "boolean") return null;
			if (!obj.ok && (typeof obj.reason !== "string" || !REASONS.includes(obj.reason))) return null;
			return obj as ExtensionMessage;
		case "ping":
			return obj as ExtensionMessage;
		default:
			return null;
	}
}
