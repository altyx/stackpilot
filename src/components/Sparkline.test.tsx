import { fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { Sparkline } from './Sparkline';

function layout(width: number) {
  fireEvent(screen.UNSAFE_getByType(View), 'layout', {
    nativeEvent: { layout: { width, height: 48, x: 0, y: 0 } },
  });
}

describe('Sparkline', () => {
  it('draws nothing until its width is known', () => {
    render(<Sparkline values={[1, 2, 3]} slots={10} ceiling={10} color="#000" />);
    expect(screen.queryAllByTestId('sparkline-line', { includeHiddenElements: true })).toHaveLength(
      0,
    );
  });

  it('draws one line per run of readings, broken where one is missing', () => {
    render(<Sparkline values={[1, 2, null, 3, 4]} slots={10} ceiling={10} color="#000" />);
    layout(300);
    expect(screen.getAllByTestId('sparkline-line', { includeHiddenElements: true })).toHaveLength(
      2,
    );
  });
});
