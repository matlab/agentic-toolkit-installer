// Copyright 2026 The MathWorks, Inc.
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const reportSmokeResult = require("../src/report-smoke-result.js");
const { SMOKE_FAILURE_LABEL, NEEDS_TRIAGE_LABEL } = reportSmokeResult;

const RUN_URL = "https://github.com/org/repo/actions/runs/123";

function createMocks({ openIssues = [] } = {}) {
    return {
        github: {
            rest: {
                issues: {
                    listForRepo: vi.fn().mockResolvedValue({ data: openIssues }),
                    create: vi.fn().mockResolvedValue({ data: { number: 7 } }),
                    createComment: vi.fn().mockResolvedValue({}),
                    update: vi.fn().mockResolvedValue({}),
                    removeLabel: vi.fn().mockResolvedValue({}),
                },
            },
        },
        context: {
            serverUrl: "https://github.com",
            repo: { owner: "org", repo: "repo" },
            runId: 123,
        },
        core: {
            info: vi.fn(),
        },
    };
}

describe("reportSmokeResult", () => {
    it("looks only for open issues with the failure label", async () => {
        const { github, context, core } = createMocks();

        await reportSmokeResult({ github, context, core, result: "failure" });

        expect(github.rest.issues.listForRepo).toHaveBeenCalledWith(
            expect.objectContaining({ labels: SMOKE_FAILURE_LABEL, state: "open" }),
        );
    });

    it("opens an issue with the failure and triage labels when a run fails and no issue is open", async () => {
        const { github, context, core } = createMocks();

        await reportSmokeResult({ github, context, core, result: "failure" });

        expect(github.rest.issues.create).toHaveBeenCalledWith(
            expect.objectContaining({
                labels: [SMOKE_FAILURE_LABEL, NEEDS_TRIAGE_LABEL],
                body: expect.stringContaining(RUN_URL),
            }),
        );
        expect(github.rest.issues.createComment).not.toHaveBeenCalled();
    });

    it("comments on the open issue when a run fails again", async () => {
        const { github, context, core } = createMocks({ openIssues: [{ number: 42 }] });

        await reportSmokeResult({ github, context, core, result: "failure" });

        expect(github.rest.issues.createComment).toHaveBeenCalledWith(
            expect.objectContaining({ issue_number: 42, body: expect.stringContaining(RUN_URL) }),
        );
        expect(github.rest.issues.create).not.toHaveBeenCalled();
        expect(github.rest.issues.update).not.toHaveBeenCalled();
    });

    it("closes the open issue with a comment when a run passes", async () => {
        const { github, context, core } = createMocks({
            openIssues: [{ number: 42, labels: [{ name: SMOKE_FAILURE_LABEL }] }],
        });

        await reportSmokeResult({ github, context, core, result: "success" });

        expect(github.rest.issues.createComment).toHaveBeenCalledWith(
            expect.objectContaining({ issue_number: 42, body: expect.stringContaining(RUN_URL) }),
        );
        expect(github.rest.issues.update).toHaveBeenCalledWith(
            expect.objectContaining({ issue_number: 42, state: "closed", state_reason: "completed" }),
        );
    });

    it("removes the triage labels but keeps the failure label when it closes the issue", async () => {
        const { github, context, core } = createMocks({
            openIssues: [
                {
                    number: 42,
                    labels: [{ name: SMOKE_FAILURE_LABEL }, { name: NEEDS_TRIAGE_LABEL }, { name: "in-progress" }],
                },
            ],
        });

        await reportSmokeResult({ github, context, core, result: "success" });

        expect(github.rest.issues.removeLabel).toHaveBeenCalledTimes(2);
        expect(github.rest.issues.removeLabel).toHaveBeenCalledWith(
            expect.objectContaining({ issue_number: 42, name: NEEDS_TRIAGE_LABEL }),
        );
        expect(github.rest.issues.removeLabel).toHaveBeenCalledWith(
            expect.objectContaining({ issue_number: 42, name: "in-progress" }),
        );
    });

    it("changes no issue when a run passes and no issue is open", async () => {
        const { github, context, core } = createMocks();

        await reportSmokeResult({ github, context, core, result: "success" });

        expect(github.rest.issues.create).not.toHaveBeenCalled();
        expect(github.rest.issues.createComment).not.toHaveBeenCalled();
        expect(github.rest.issues.update).not.toHaveBeenCalled();
    });

    it("reports a cancelled run, because a run that times out is cancelled", async () => {
        const { github, context, core } = createMocks();

        await reportSmokeResult({ github, context, core, result: "cancelled" });

        expect(github.rest.issues.create).toHaveBeenCalledWith(
            expect.objectContaining({ body: expect.stringContaining("`cancelled`") }),
        );
    });

    it("opens an issue when only a pull request has the failure label", async () => {
        const { github, context, core } = createMocks({
            openIssues: [{ number: 42, pull_request: {} }],
        });

        await reportSmokeResult({ github, context, core, result: "failure" });

        expect(github.rest.issues.create).toHaveBeenCalled();
        expect(github.rest.issues.createComment).not.toHaveBeenCalled();
    });
});
