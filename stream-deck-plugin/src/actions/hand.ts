import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.hand" })
export class HandAction extends MeetKey {
	constructor() {
		super("hand");
	}
}
