import { AssistantMessageComponent, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const PATCH_MARKER = Symbol.for("karunon.pi.autoCollapseThinking.patch");
const TRACKED_COMPONENTS = Symbol.for("karunon.pi.autoCollapseThinking.tracked");

type ContentBlock = { type?: string };

type ThinkingMessage = {
  content?: ContentBlock[];
};

type PatchableAssistantMessage = {
  hideThinkingBlock: boolean;
  thinkingVisibilityOverrides: Map<number, boolean>;
  lastMessage?: ThinkingMessage;
  isStreaming: boolean;
  updateContent: (message: ThinkingMessage, isStreaming?: boolean) => void;
  setHideThinkingBlock: (hide: boolean) => void;
  [PATCH_MARKER]?: true;
  [TRACKED_COMPONENTS]?: Set<PatchableAssistantMessage>;
};

const getTrackedComponents = (proto: PatchableAssistantMessage): Set<PatchableAssistantMessage> => {
  proto[TRACKED_COMPONENTS] ??= new Set();
  return proto[TRACKED_COMPONENTS];
};

const installAutoCollapseThinkingPatch = (): void => {
  const proto = AssistantMessageComponent.prototype as unknown as PatchableAssistantMessage;
  if (proto[PATCH_MARKER]) return;

  const trackedComponents = getTrackedComponents(proto);
  const originalUpdateContent = proto.updateContent;

  proto.updateContent = function patchedUpdateContent(
    this: PatchableAssistantMessage,
    message: ThinkingMessage,
    isStreaming = this.isStreaming,
  ) {
    const wasStreaming = this.isStreaming;
    const isCompleted = !isStreaming;
    const hasToolCalls = message?.content?.some((content) => content.type === "toolCall") ?? false;
    const isHistory = this.lastMessage === undefined;

    // Collapse a finished answer, and collapse history on load. Intermediate
    // tool-call messages stay expanded until the run settles so the reasoning
    // remains readable while tools execute.
    if (isCompleted && (isHistory || (wasStreaming && !hasToolCalls))) {
      this.hideThinkingBlock = true;
      this.thinkingVisibilityOverrides.clear();
    }

    if (isStreaming || wasStreaming) {
      trackedComponents.add(this);
    }

    return originalUpdateContent.call(this, message, isStreaming);
  };

  proto[PATCH_MARKER] = true;
};

export default function autoCollapseThinking(pi: ExtensionAPI): void {
  installAutoCollapseThinkingPatch();

  pi.on("agent_settled", async () => {
    const proto = AssistantMessageComponent.prototype as unknown as PatchableAssistantMessage;
    const trackedComponents = getTrackedComponents(proto);
    for (const component of trackedComponents) {
      component.setHideThinkingBlock(true);
    }
    trackedComponents.clear();
  });
}
