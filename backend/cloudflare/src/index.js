import { handle } from "./api.js";
export default { fetch: (req, env, ctx) => handle(req, env, ctx) };
