import assert from "node:assert/strict";
import test from "node:test";
import { CustomMessageComponent } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { harness, lines, WIDE } from "./helpers.ts";

const task = { id: "b95199182", name: "Compare HTTP prompts", status: "completed" };
const original = "Output: .pi/tasks/b95199182.output";

const originalLines = ["", original.padEnd(WIDE)];

function notification(details: unknown, customType = "background-task-notification") {
	const message = {
		role: "custom" as const,
		customType: customType,
		details: details,
		content: original,
		display: true,
		timestamp: Date.now(),
	};
	return new CustomMessageComponent(message, () => new Text(original, 0, 0));
}

test("background notifications collapse to one row and retain the original expanded view", async () => {
	const session = harness();
	await session.startSession();
	const component = notification(task);
	const compact = ["◆ bg completed b95199182 Compare HTTP prompts"];
	assert.deepEqual(lines(component), compact);
	component.setExpanded(true);
	assert.deepEqual(lines(component), originalLines);
	component.setExpanded(false);
	assert.deepEqual(lines(component), compact);
	await session.command("off");
	assert.deepEqual(lines(component), originalLines);
});

test("failed tasks keep the exit code visible once, even at narrow widths", async () => {
	await harness().startSession();
	const failed = notification({ ...task, status: "failed", exitCode: 1, error: "Exited with code 1" });
	assert.deepEqual(lines(failed), ["◆ bg failed · exit 1 b95199182 Compare HTTP prompts"]);
	const narrowWidth = 24;
	assert.deepEqual(lines(failed, narrowWidth), ["◆ bg failed · exit 1 b9…"]);
});

test("killed tasks preserve additional error text on one line", async () => {
	await harness().startSession();
	const killed = notification({ ...task, status: "killed", error: "Stopped\nby user" });
	assert.deepEqual(lines(killed), ["◆ bg killed b95199182 Compare HTTP prompts · Stopped by user"]);
});

test("other message types and missing or unknown task data keep their renderer", async () => {
	await harness().startSession();
	assert.deepEqual(lines(notification(task, "another-extension")), originalLines);
	assert.deepEqual(lines(notification(undefined)), originalLines);
	assert.deepEqual(lines(notification({ ...task, status: "unknown" })), originalLines);
});
