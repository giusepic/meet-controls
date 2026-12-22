import { action } from "@elgato/streamdeck";

import { MeetKey } from "./shared.ts";

@action({ UUID: "com.giuseppedapolito.meetcontrols.camera" })
export class CameraAction extends MeetKey {
	constructor() {
		super("camera");
	}
}
