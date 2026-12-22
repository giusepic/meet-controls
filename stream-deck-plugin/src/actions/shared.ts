import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import type { KeyAction, KeyDownEvent, WillAppearEvent, WillDisappearEvent, DidReceiveSettingsEvent } from "@elgato/streamdeck";

import { keyLook } from "../keystate.ts";
import { createLookApplier } from "../refresh.ts";
import type { ActionName } from "../keystate.ts";
import { createRuntime } from "../runtime.ts";
import { createRouter } from "../router.ts";
import { startServer } from "../server.ts";
import { buildCommand, openUrl } from "../settings.ts";

type Settings = Record<string, string>;

// One runtime for the whole plugin: it owns the router and the loopback server.
export const runtime = createRuntime({
	startServer,
	createRouter: () => createRouter(),
	log: (message) => streamDeck.logger.info(message),
});

type Instance = { action: KeyAction<Settings>; name: ActionName; settings: Settings };
const instances = new Map<string, Instance>();
const applier = createLookApplier();
let subscribed = false;

/** Redraw every visible key from the router's current status. Never throws. */
export function refreshAll(): void {
	const status = runtime.status();
	for (const [id, inst] of instances) {
		try {
			// A look without a title resets the key (clears a stale "No ext"), see refresh.ts.
			applier.apply(id, inst.action, keyLook(status, inst.name, inst.settings));
		} catch (err) {
			streamDeck.logger.error(`refresh failed: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
}

function subscribeOnce(): void {
	if (subscribed) return;
	subscribed = true;
	runtime.onChange(refreshAll);
}

/** Press handler. Stream Deck does not await it in a Multi Action, and nothing relies on that. Never throws. */
export async function press(ev: KeyDownEvent<Settings>, action: ActionName): Promise<void> {
	try {
		const settings = ev.payload.settings ?? {};
		if (action === "open") {
			await streamDeck.system.openUrl(openUrl(settings));
			return;
		}
		const cmd = buildCommand(action, settings);
		if (!cmd) return;
		const result = await runtime.router.command(cmd);
		if (!result.ok) await ev.action.showAlert();
	} catch (err) {
		streamDeck.logger.error(`press failed: ${err instanceof Error ? err.message : String(err)}`);
		try {
			await ev.action.showAlert();
		} catch {
			// nothing more to do
		}
	}
}

/** Base for all eleven keys; each subclass only supplies its name and UUID. */
export class MeetKey extends SingletonAction<Settings> {
	readonly #name: ActionName;

	constructor(name: ActionName) {
		super();
		this.#name = name;
	}

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		if (!ev.action.isKey()) return;
		subscribeOnce();
		applier.forget(ev.action.id); // a fresh key face: send the title again
		instances.set(ev.action.id, { action: ev.action, name: this.#name, settings: ev.payload.settings ?? {} });
		refreshAll();
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		instances.delete(ev.action.id);
		applier.forget(ev.action.id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
		const inst = instances.get(ev.action.id);
		if (inst) {
			inst.settings = ev.payload.settings ?? {};
			refreshAll();
		}
	}

	override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		await press(ev, this.#name);
	}
}
