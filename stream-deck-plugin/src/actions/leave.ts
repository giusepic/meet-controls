import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.leave" })
export class LeaveAction extends MeetKey {
	constructor() {
		super("leave");
	}
}
