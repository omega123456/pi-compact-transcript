import assert from "node:assert/strict";
import test from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { harness, lines } from "./helpers.ts";

const blocked = "[pi-automode] Action blocked; the tool did not run. ";
const quota = "Codex error: The usage limit has been reached";
const limit = blocked + "Fast classifier failed; auto mode fails closed: " + quota + " Do not claim success, rely on effects from this call, or attempt an equivalent workaround.";
const notice = "  └─ USAGE LIMIT  Codex usage limit reached. Auto Mode blocked the call before it ran.";

function failure(text: string) {
	return { isError: true, content: [{ type: "text", text }] };
}

async function session() {
	const transcript = harness();
	await transcript.startSession();
	return transcript;
}

test("long Agent and shell previews cannot displace the limit notice", async () => {
	const transcript = await session();
	const command = "pnpm exec prettier --write ".repeat(10);
	for (const name of ["Agent", "bash"]) {
		const component = transcript.restore(name, name, { command }, failure(limit));
		assert.equal(lines(component)[1], notice);
		for (const width of [80, 16, 11, 6, 1]) {
			const rendered = lines(component, width);
			assert.ok(rendered.every(line => visibleWidth(line) <= width));
			if (width >= 11) assert.match(rendered[1], /USAGE LIMIT/);
		}
		assert.equal(lines(component)[1], notice);
		await transcript.assistantText();
	}
});

test("recognizes specific causes without treating successful output as an error", async () => {
	const transcript = await session();
	const examples = [
		[quota, /USAGE LIMIT  Codex usage limit reached\.$/],
		[blocked + "Path denied by policy: private", /DENIED .*before it ran\. Path denied/],
		[blocked + "Classifier failed", /BLOCKED .*before it ran\. Classifier failed/],
		["HTTP 429", /RATE LIMITED/],
		["cancelled", /CANCELLED/],
		["\n\x1b[31mMissing file\x1b[0m\nstack", /FAILED  Missing file$/],
		["", /FAILED  No error details available\./],
	] as const;
	for (const [text, expected] of examples) {
		const component = transcript.restore(text || "empty", "read", {}, failure(text));
		assert.match(lines(component)[1], expected);
	}
	const success = transcript.restore("success", "read", {}, { ...failure(limit), isError: false });
	assert.equal(lines(success).length, 1);
});

test("completion order does not move a shared notice or inflate activity", async () => {
	const transcript = await session();
	const first = await transcript.start("first", "Agent");
	const middle = await transcript.start("middle", "bash", { command: "ls" });
	const last = await transcript.start("last", "read", { path: "file" });
	await transcript.finish("last", failure(limit));
	await transcript.finish("first", failure(limit));
	assert.equal(lines(first)[1], notice);
	await transcript.finish("middle", failure(limit));
	assert.equal(lines(first).length, 1);
	assert.equal(lines(middle).length, 1);
	assert.match(lines(last)[1], /3 calls blocked/);
	const click = { type: "click", button: "left", y: 1 } as Parameters<typeof last.handleMouse>[0];
	assert.deepEqual(last.handleMouse(click), { handled: true });
	assert.match(lines(last).join(" "), /Do not claim success/);
	assert.match(lines(middle)[1], /2 calls blocked/);
	last.setExpanded(false);
	assert.match(lines(last)[1], /3 calls blocked/);
	await transcript.emit("agent_end");
	const data = transcript.entries[0].data;
	assert.equal(data.blocked, 3);
	assert.equal(data.failed + data.reads + data.commands + data.others, 0);
	assert.match(lines(transcript.renderSummary(data))[0], /^3 blocked/);
});

test("parallel shell failures keep both actions when the last one finishes first", async () => {
	const transcript = await session();
	const first = await transcript.start("first", "bash", { command: "first" });
	const last = await transcript.start("last", "bash", { command: "last" });
	await transcript.finish("last", failure(limit));
	await transcript.finish("first", failure(limit));
	assert.deepEqual(lines(first), ["◆ $ first"]);
	assert.equal(lines(last)[0], "◆ $ last");
	assert.match(lines(last)[1], /2 calls blocked/);
});

test("missing diagnostics remain separate", async () => {
	const transcript = await session();
	const first = transcript.restore("first", "read", {}, failure(""));
	const second = transcript.restore("second", "read", {}, failure(""));
	assert.match(lines(first)[1], /No error details available/);
	assert.match(lines(second)[1], /No error details available/);
});

test("restored groups stop at text and distinct reasons, even when clipped", async () => {
	const transcript = await session();
	const restore = (id: string, reason = limit) => transcript.restore(id, "bash", { command: id }, failure(reason));
	const first = restore("first");
	const second = restore("second");
	await transcript.assistantText();
	const third = restore("third");
	const fourth = restore("fourth", limit.replace("Fast", "Detailed"));
	assert.equal(lines(first).length, 1);
	assert.match(lines(second)[1], /2 calls blocked/);
	assert.equal(lines(third)[1], notice);
	assert.equal(lines(fourth)[1], notice);
});

test("script blocks share a notice and do not erase a prior successful read", async () => {
	const transcript = await session();
	const args = { path: "file" };
	await transcript.start("read", "read", args);
	await transcript.finish("read");
	const script = await transcript.start("script", "codemode");
	const call = { name: "read", args: JSON.stringify(args), status: "error", error: limit };
	await transcript.finish("script", { details: { calls: [call, call] } });
	assert.equal(lines(script).length, 3);
	assert.match(lines(script)[2], /2 calls blocked/);
	await transcript.start("shell", "bash", { command: "false" });
	await transcript.finish("shell", failure("exit 1"));
	await transcript.emit("agent_end");
	const summary = transcript.renderSummary(transcript.entries[0].data);
	assert.match(lines(summary)[0], /Read 1 file, ran 1 command, 2 blocked, 1 failed/);
});
