/** Server wiring for the JSON API; the pipeline itself lives in `api-pipeline.ts`. */
import { getSql } from "@/lib/db";
import { handleApiWith, handleFeedWith, handlePostWith } from "./api-pipeline.ts";
import { kickNewsBootstrap } from "./news-bootstrap.server.ts";

type ApiArgs = [
  request: Request,
  withBody: boolean | "optional",
  run: Parameters<typeof handleApiWith>[3],
];

export const handleApi = (...[request, withBody, run]: ApiArgs) =>
  handleApiWith(getSql, request, withBody, run);
export const handleFeed = async (request: Request) => {
  await kickNewsBootstrap();
  return handleFeedWith(getSql, request);
};
export const handlePost = (postId: string) => handlePostWith(getSql, postId);
