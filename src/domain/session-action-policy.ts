import type { SessionStatus, SessionType } from "./renode-session";
import type { SessionActionName } from "../ui/control-panel";

export function canRunSessionAction(type: SessionType, status: SessionStatus, action: SessionActionName): boolean {
  switch (action) {
    case "check":
      return status !== "checking" && status !== "starting";
    case "connect":
      if (type !== "remote") {
        return true;
      }
      return status !== "checking" && status !== "starting";
    case "start":
      return status === "idle" || status === "stopped" || status === "error";
    case "startWithDebug":
      return status === "idle" || status === "stopped" || status === "error" || status === "running";
    case "uartLogTest":
      return type === "remote" && (status === "idle" || status === "stopped" || status === "error");
    case "stop":
      return status === "running" || status === "debugging";
    default:
      return false;
  }
}
