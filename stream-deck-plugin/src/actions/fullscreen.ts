import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.fullscreen" })
export class FullscreenAction extends MeetKey {
	constructor() {
		super("fullscreen");
	}
}
