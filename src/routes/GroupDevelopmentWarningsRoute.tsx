import { Box, Callout, Code, Header } from "react-lib-tools";
import { html as InvalidGroupLayoutHTML } from "../../public/generated/examples/InvalidGroupLayout.json";
import { html as LayoutWarningStylesHTML } from "../../public/generated/examples/LayoutWarningStyles.json";
import { Group } from "../components/styled-panels/Group";
import { Panel } from "../components/styled-panels/Panel";

export default function GroupDevelopmentWarningsRoute() {
  return (
    <Box direction="column" gap={4}>
      <Header section="Flex" title="Development warnings" />
      <div>
        In development builds, this library logs warnings about likely mistakes.
        Each warning is only logged once, and production builds don't include
        them.
      </div>
      <div>
        One of these is a group whose panels can't add up to 100% because their
        size constraints conflict with its size; for example, two panels that
        can each be at most 150px wide can't fill a group that's much wider than
        300px:
      </div>
      <Code html={InvalidGroupLayoutHTML} />
      <div>
        In development builds, a <code>Group</code> like this has a{" "}
        <code>data-layout-warning</code> attribute: <code>"underfilled"</code>{" "}
        if its panels' max sizes can't fill it (part of it is left empty), or{" "}
        <code>"overfilled"</code> if their min sizes don't fit (they're shrunk
        below them). The attribute is removed once the layout is valid again, so
        it can be used to make misconfigured layouts easy to spot:
      </div>
      <Code html={LayoutWarningStylesHTML} />
      <div>
        The group below is too wide for its panels to fill it, so in a
        development build it would have the attribute (and the outline style):
      </div>
      <Group className="h-20! outline-1! outline-dashed! outline-red-500! -outline-offset-1!">
        <Panel maxSize="150px">left</Panel>
        <Panel maxSize="150px">right</Panel>
      </Group>
      <Callout intent="primary">
        This site is a production build, so the validation error above is
        simulated.
      </Callout>
    </Box>
  );
}
