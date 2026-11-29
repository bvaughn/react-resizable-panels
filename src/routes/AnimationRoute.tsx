import { useRef, useState } from "react";
import { Box, Callout, Code, Header, SectionHeader } from "react-lib-tools";
import {
  useGroupRef,
  useIsResizing,
  usePanelRef
} from "react-resizable-panels";
import { html as AnimatedLayoutChangesHTML } from "../../public/generated/examples/AnimatedLayoutChanges.json";
import { html as UseIsTransitioningHTML } from "../../public/generated/examples/UseIsTransitioning.json";
import { DemoButton } from "../components/DemoButton";
import { Link } from "../components/Link";
import { SnapRuler } from "../components/SnapRuler";
import { Group } from "../components/styled-panels/Group";
import { Panel } from "../components/styled-panels/Panel";
import { Separator } from "../components/styled-panels/Separator";
import { useIsTransitioning } from "./examples/UseIsTransitioning";

const SNAP_SIZES = [25, 50, 75];

// "!" is needed to override the site's global "transition: none"
const ANIMATED_GROUP_CLASS_NAME =
  "motion-safe:[&:not([data-resizing])>[data-panel]]:[transition:flex-grow_200ms_ease-out]!";

export default function AnimationRoute() {
  const groupRef = useGroupRef();
  const panelRef = usePanelRef();
  const [showRightPanel, setShowRightPanel] = useState(true);

  return (
    <Box direction="column" gap={4}>
      <Header section="Flex" title="Animation" />
      <div>
        Panels are sized using the <code>flex-grow</code> style, so layout
        changes can be animated with a CSS transition. A group has a{" "}
        <code>data-resizing</code> attribute while one of its separators is
        being dragged, and until its initial layout has been applied; leaving
        the transition off then keeps panels from lagging behind the pointer, or
        growing from nothing as the page loads.
      </div>
      <Code html={AnimatedLayoutChangesHTML} />
      <div>
        Every other layout change is animated, including{" "}
        <Link to="/examples/snap-sizes">snapping</Link> once a separator is
        released, the keyboard (focus the separator and press the arrow keys or
        Enter), double-clicking a separator, and the{" "}
        <Link to="/imperative-api/panel">imperative API</Link>:
      </div>
      <SnapRuler horizontal={SNAP_SIZES}>
        <Group
          className={ANIMATED_GROUP_CLASS_NAME}
          groupRef={groupRef}
          snapBehavior="on-release"
        >
          <Panel
            collapsible
            defaultSize="50%"
            id="left"
            minSize="10%"
            panelRef={panelRef}
            showSizeAsPercentage
            snapSizes={["25%", "50%", "75%"]}
          >
            left
          </Panel>
          <Separator />
          <Panel id="right" showSizeAsPercentage>
            right
          </Panel>
        </Group>
      </SnapRuler>
      <div className="flex flex-wrap gap-2">
        <DemoButton onClick={() => panelRef.current?.collapse()}>
          Collapse
        </DemoButton>
        <DemoButton onClick={() => panelRef.current?.expand()}>
          Expand
        </DemoButton>
        <DemoButton onClick={() => panelRef.current?.resize("75%")}>
          Resize to 75%
        </DemoButton>
        <DemoButton
          onClick={() => groupRef.current?.setLayout({ left: 50, right: 50 })}
        >
          Reset layout
        </DemoButton>
      </div>
      <Callout intent="primary">
        The <code>onLayoutChange</code> and <code>onLayoutChanged</code>{" "}
        callbacks report the final sizes right away, rather than while panels
        are animating. A panel's <code>onResize</code> callback follows its
        rendered size, so it is called throughout the transition.
      </Callout>
      <Callout>
        Panels whose sizes depend on their group's size (those with{" "}
        <Link to="/examples/group-resize-behavior">
          <code>groupResizeBehavior="preserve-pixel-size"</code>
        </Link>{" "}
        or snap sizes) also animate when the group is resized, so they may lag
        behind while (for example) the window is being resized.
      </Callout>
      <SectionHeader>Waiting for animations to finish</SectionHeader>
      <div>
        The{" "}
        <Link to="/hooks/use-is-resizing">
          <code>useIsResizing</code>
        </Link>{" "}
        hook only returns <code>true</code> while a separator is being dragged,
        so content that redraws whenever its size changes (e.g. a chart using a{" "}
        <code>ResizeObserver</code>) still redraws on every frame of an animated
        layout change. To wait until the animation has finished, also listen for
        the panel's transition events:
      </div>
      <Code html={UseIsTransitioningHTML} />
      <div>
        Listen for <code>transitioncancel</code> as well as{" "}
        <code>transitionend</code>, since dragging a separator while a panel is
        animating removes the transition (and cancels it). Only the panel's own{" "}
        <code>flex-grow</code> transitions are counted, since transition events
        from its content (e.g. a nested group) bubble up to it.
      </div>
      <div>
        Drag the separator and release it between snap sizes, or focus it and
        press the arrow keys:
      </div>
      <SnapRuler horizontal={SNAP_SIZES}>
        <Group className={ANIMATED_GROUP_CLASS_NAME} snapBehavior="on-release">
          <Panel
            defaultSize="50%"
            id="transitioning-left"
            snapSizes={["25%", "50%", "75%"]}
          >
            <ChartStatus />
          </Panel>
          <Separator />
          <Panel id="transitioning-right">
            <ChartStatus />
          </Panel>
        </Group>
      </SnapRuler>
      <SectionHeader>Adding and removing panels</SectionHeader>
      <div>
        <Link to="/examples/conditional-panels">Conditionally rendered</Link>{" "}
        panels are animated too. A panel that's added grows from nothing as the
        other panels make room for it, and when a panel is removed, the other
        panels grow to fill its space:
      </div>
      <Group className={ANIMATED_GROUP_CLASS_NAME}>
        <Panel id="conditional-left" minSize="10%" showSizeAsPercentage>
          left
        </Panel>
        <Separator />
        <Panel id="conditional-center" minSize="10%" showSizeAsPercentage>
          center
        </Panel>
        {showRightPanel && (
          <>
            <Separator />
            <Panel id="conditional-right" minSize="10%" showSizeAsPercentage>
              right
            </Panel>
          </>
        )}
      </Group>
      <div>
        <DemoButton onClick={() => setShowRightPanel(!showRightPanel)}>
          {showRightPanel ? "Remove right panel" : "Add right panel"}
        </DemoButton>
      </div>
      <Callout>
        The <Link to="/examples/workspace">Workspace</Link> component's splits
        are groups too, but animating them isn't recommended. Most changes to a
        workspace (e.g. dragging a tab to a new place) change its structure,
        which can't be animated.
      </Callout>
      <div>
        Grids can be animated too (see{" "}
        <Link to="/examples/grid-animation">animating grids</Link>).
      </div>
    </Box>
  );
}

function ChartStatus() {
  const ref = useRef<HTMLDivElement>(null);
  const isResizing = useIsResizing();
  const isTransitioning = useIsTransitioning(ref);

  return (
    <div ref={ref}>
      {isResizing ? "resizing…" : isTransitioning ? "animating…" : "idle"}
    </div>
  );
}
