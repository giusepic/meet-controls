import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.open" })
export class OpenAction extends MeetKey {
	constructor() {
		super("open");
	}
}
