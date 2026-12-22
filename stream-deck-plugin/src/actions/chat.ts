import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.chat" })
export class ChatAction extends MeetKey {
	constructor() {
		super("chat");
	}
}
