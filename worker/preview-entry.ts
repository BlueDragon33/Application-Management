/** Explicit Cloudflare Preview entry. Never part of the Node or Production build. */
export { default } from "./index";
import { WorkerEntrypoint } from "cloudflare:workers";
import { fetchCourseworkPreviewProof } from "./coursework-proof.mjs";

// The default HTTP handler does not route any Coursework proof operation.
export class CourseworkPreviewProof extends WorkerEntrypoint {
  fetch(request: Request) {
    return fetchCourseworkPreviewProof(request, this.env);
  }
}
