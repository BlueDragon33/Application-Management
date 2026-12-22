import { WorkerEntrypoint } from "cloudflare:workers";
import { denyPrivateProof, handlePrivateProof } from "./coursework-maintenance-host.mjs";

export default { fetch: denyPrivateProof };
export class CourseworkMaintenanceDispatchProof extends WorkerEntrypoint {
  fetch(request) { return handlePrivateProof("sender",request,this.env); }
}
export class CourseworkMaintenanceRecoveryProof extends WorkerEntrypoint {
  fetch(request) { return handlePrivateProof("executor",request,this.env); }
}
export class CourseworkMaintenanceReviewProof extends WorkerEntrypoint {
  fetch(request) { return handlePrivateProof("reviewer",request,this.env); }
}
