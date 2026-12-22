import { Box, Callout, Code, Header } from "react-lib-tools";
import { html as LayoutWarningStylesHTML } from "../../public/generated/examples/LayoutWarningStyles.json";
import { html as WorkspaceInvalidLayoutModelHTML } from "../../public/generated/examples/WorkspaceInvalidLayoutModel.json";
import { Link } from "../components/Link";
import { DemoWorkspace } from "../components/workspace/WorkspaceDemo";
import { invalidLayoutModel } from "./examples/WorkspaceInvalidLayoutModel";

export default function WorkspaceDevelopmentWarningsRoute() {
  return (
    <Box direction="column" gap={4}>
      <Header section="Workspace" title="Development warnings" />
      <div>
        In development builds, this library logs warnings about likely mistakes,
        such as duplicate ids in a <code>Workspace</code> model or a{" "}
        <code>renderTab</code> function that doesn't pass its props along. Each
        warning is only logged once, and production builds don't include them.
      </div>
      <div>
        One of these is a split whose tabsets' min sizes don't fit in it; for
        example, two tabsets that must each be at least 300px wide don't fit in
        a workspace that's much narrower than 600px:
      </div>
      <Code html={WorkspaceInvalidLayoutModelHTML} />
      <div>
        In development builds, a split like this has a{" "}
        <code>data-layout-warning="overfilled"</code> attribute (on its{" "}
        <code>data-split</code> element) until its tabsets fit again, so it can
        be used to make misconfigured layouts easy to spot:
      </div>
      <Code html={LayoutWarningStylesHTML} />
      <div>
        The workspace below is too narrow for its tabsets, so in a development
        build it would have the attribute (and the outline style):
      </div>
      <DemoWorkspace
        className="h-60 w-120! [&_[data-split]]:outline-1! [&_[data-split]]:outline-dashed! [&_[data-split]]:outline-red-500! [&_[data-split]]:-outline-offset-1!"
        defaultModel={invalidLayoutModel}
        showMaximizeButtons={false}
      />
      <Callout intent="primary">
        This site is a production build, so the validation error above is
        simulated.
      </Callout>
      <Callout>
        A tabset's max size never leaves part of a split empty; it's ignored
        instead (with a separate warning) when nothing else can take up the rest
        of the space (see{" "}
        <Link to="/examples/workspace/sizing/min-max-sizes">min/max sizes</Link>
        ).
      </Callout>
    </Box>
  );
}
