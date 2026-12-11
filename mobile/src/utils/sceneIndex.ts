// sceneIndex base conversion — SINGLE conversion point for the v1(1-based) <-> v2(0-based) split.
// Contract (server/api-spec/endpoints.md v2 @ 5cc0982): sceneIndex is 0-based everywhere in the v2 API;
// v1 bundled JSON scenes[].index was 1-based; migration mapping: v2.sceneIndex = v1.scene.index - 1.
// Display layer (UI shows 1-based scene numbers) converts back through sceneIndexToDisplay only.

/** v2 0-based sceneIndex -> display number (1-based, user-visible). */
export function sceneIndexToDisplay(v2SceneIndex: number): number {
  return v2SceneIndex + 1;
}

/** v1 1-based scene.index -> v2 0-based sceneIndex (v1->v2 data migration). */
export function v1SceneIndexToV2(v1SceneIndex: number): number {
  return v1SceneIndex - 1;
}
