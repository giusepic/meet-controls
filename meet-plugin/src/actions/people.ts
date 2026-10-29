import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.people" })
export class PeopleAction extends MeetKey {
	constructor() {
		super("people");
	}
}
