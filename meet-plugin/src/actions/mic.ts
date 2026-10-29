import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.mic" })
export class MicAction extends MeetKey {
	constructor() {
		super("mic");
	}
}
