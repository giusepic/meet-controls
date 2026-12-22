import streamDeck from "@elgato/streamdeck";

import { CameraAction } from "./actions/camera.ts";
import { ChatAction } from "./actions/chat.ts";
import { FullscreenAction } from "./actions/fullscreen.ts";
import { HandAction } from "./actions/hand.ts";
import { LeaveAction } from "./actions/leave.ts";
import { MicAction } from "./actions/mic.ts";
import { OpenAction } from "./actions/open.ts";
import { PeopleAction } from "./actions/people.ts";
import { ReactAction } from "./actions/react.ts";
import { runtime } from "./actions/shared.ts";
import { isStatusRequest, statusMessage } from "./inspector.ts";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new MicAction());
streamDeck.actions.registerAction(new CameraAction());
streamDeck.actions.registerAction(new HandAction());
streamDeck.actions.registerAction(new ChatAction());
streamDeck.actions.registerAction(new PeopleAction());
streamDeck.actions.registerAction(new LeaveAction());
streamDeck.actions.registerAction(new ReactAction());
streamDeck.actions.registerAction(new FullscreenAction());
streamDeck.actions.registerAction(new OpenAction());

// Tell the open inspector (if any) what the router sees. Never throws.
function sendStatus(): void {
	try {
		void streamDeck.ui.sendToPropertyInspector(statusMessage(runtime.status())).catch(() => {});
	} catch {
		// no inspector open
	}
}

// Pushes alone are lost if the inspector page has not loaded yet, so the inspector also asks
// (ui/status.js sends getStatus on load and every 3 s) and we answer.
runtime.onChange(sendStatus);
streamDeck.ui.onDidAppear(sendStatus);
streamDeck.ui.onSendToPlugin((ev) => {
	if (isStatusRequest(ev.payload)) sendStatus();
});

// The port is a global setting; runtime validates it and falls back to the default.
streamDeck.settings.onDidReceiveGlobalSettings<{ port?: string | number }>((ev) => {
	void runtime.setPort(ev.settings.port as number);
});

void streamDeck.settings
	.getGlobalSettings<{ port?: string | number }>()
	.then((s) => runtime.start(s.port as number))
	.catch(() => runtime.start(NaN));

streamDeck.connect();
