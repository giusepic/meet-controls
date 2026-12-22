import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.react" })
export class ReactAction extends MeetKey {
	constructor() {
		super("react");
	}
}
