import { handle } from "./api.js";
export default { fetch: (req, env) => handle(req, env) };
