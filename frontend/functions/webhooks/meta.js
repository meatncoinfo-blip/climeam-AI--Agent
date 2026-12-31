import { handle } from "../_api.js";
export const onRequest = (context) => handle(context.request, context.env);
