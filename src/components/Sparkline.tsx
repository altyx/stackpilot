import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { sparklineSegments, type ChartPoint } from '../lib/liveStats';
import { createStyles, useTheme } from '../theme';

/** Room for the stroke at the top and bottom, so a peak isn't cut in half. */
const STROKE_WIDTH = 2;

function linePath(points: ChartPoint[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

/** The line closed down to the baseline, for the tint under the curve. */
function areaPath(points: ChartPoint[], baseline: number): string {
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath(points)} L${last.x},${baseline} L${first.x},${baseline} Z`;
}

/**
 * A small curve of recent values, without axes: the figure next to it says
 * how much, the curve only says how it moves. Decorative for screen
 * readers, which get that figure instead.
 */
export function Sparkline({
  values,
  slots,
  ceiling,
  color,
  height = 48,
}: {
  values: readonly (number | null)[];
  /** Readings the full width stands for; the newest sits on the right edge. */
  slots: number;
  /** Value drawn at the top of the chart. */
  ceiling: number;
  color: string;
  height?: number;
}) {
  const theme = useTheme();
  const styles = useStyles();
  // Drawn in real pixels rather than a stretched viewBox, which would
  // stretch the stroke along with it.
  const [width, setWidth] = useState(0);
  const inner = height - STROKE_WIDTH;
  const baseline = height - STROKE_WIDTH / 2;
  const segments =
    width > 0
      ? sparklineSegments(values, { slots, width, height: inner, ceiling }).map((points) =>
          points.map((point) => ({ x: point.x, y: point.y + STROKE_WIDTH / 2 })),
        )
      : [];

  function measure(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  return (
    <View
      style={[styles.chart, { height }]}
      onLayout={measure}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Line
            x1={0}
            y1={baseline}
            x2={width}
            y2={baseline}
            stroke={theme.colors.border}
            strokeWidth={1}
          />
          {segments.map((points, index) => (
            <Path
              key={`area-${index}`}
              d={areaPath(points, baseline)}
              fill={color}
              fillOpacity={0.15}
            />
          ))}
          {segments.map((points, index) => (
            <Path
              key={`line-${index}`}
              testID="sparkline-line"
              d={linePath(points)}
              stroke={color}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const useStyles = createStyles(() => ({
  chart: { width: '100%' },
}));
