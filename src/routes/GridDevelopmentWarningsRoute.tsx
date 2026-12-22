import { Box, Callout, Code, Header } from "react-lib-tools";
import { html as InvalidGridLayoutHTML } from "../../public/generated/examples/InvalidGridLayout.json";
import { html as LayoutWarningStylesHTML } from "../../public/generated/examples/LayoutWarningStyles.json";
import { Cell } from "../components/styled-panels/Cell";
import { Grid } from "../components/styled-panels/Grid";

export default function GridDevelopmentWarningsRoute() {
  return (
    <Box direction="column" gap={4}>
      <Header section="Grid" title="Development warnings" />
      <div>
        In development builds, this library logs warnings about likely mistakes.
        Each warning is only logged once, and production builds don't include
        them.
      </div>
      <div>
        One of these is a grid whose columns (or rows) can't add up to 100%
        because their size constraints conflict with its size; for example, two
        columns that can each be at most 150px wide can't fill a grid that's
        much wider than 300px:
      </div>
      <Code html={InvalidGridLayoutHTML} />
      <div>
        A grid's tracks always fill it, so it stretches them past their max
        sizes instead (or shrinks them below their min sizes). That's easy to
        miss, so in development builds, a <code>Grid</code> like this has a{" "}
        <code>data-layout-warning</code> attribute: <code>"underfilled"</code>{" "}
        if its tracks' max sizes can't fill it, or <code>"overfilled"</code> if
        their min sizes don't fit (or both, separated by a space, if its columns
        and rows differ). The attribute is removed once the layout is valid
        again, so it can be used to make misconfigured layouts easy to spot:
      </div>
      <Code html={LayoutWarningStylesHTML} />
      <div>
        The grid below is too wide for its columns to fill it, so in a
        development build, it would have the attribute (and the outline):
      </div>
      <Grid
        className="h-40! outline-1! outline-dashed! outline-red-500! -outline-offset-1!"
        columns={[{ maxSize: "150px" }, { maxSize: "150px" }]}
        rows={[{ minSize: "25%" }, { minSize: "25%" }]}
      >
        <Cell row={0} column={0} rowSpan={2}>
          left
        </Cell>
        <Cell row={0} column={1}>
          top
        </Cell>
        <Cell row={1} column={1}>
          bottom
        </Cell>
      </Grid>
      <Callout intent="primary">
        This site is a production build, so the validation error above is
        simulated.
      </Callout>
    </Box>
  );
}
