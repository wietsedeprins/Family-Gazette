import { useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, PanResponder, type PanResponderInstance } from 'react-native';

export interface Drag {
  start(event: GestureResponderEvent): void;
  /** How far the finger is from where it was put down. */
  move(right: number, down: number): void;
  /** Whether a list around it may take over, which it may not by default. */
  letGo?(right: number, down: number): boolean;
}

/** Follows one finger, always with the newest version of what to do. */
export function useDrag(drag: Drag): PanResponderInstance['panHandlers'] {
  const latest = useRef(drag);
  useEffect(() => {
    latest.current = drag;
  });
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => latest.current.start(event),
      onPanResponderMove: (_event, { dx, dy }) => latest.current.move(dx, dy),
      onPanResponderTerminationRequest: (_event, { dx, dy }) =>
        latest.current.letGo?.(dx, dy) ?? false,
    }),
  );
  return responder.panHandlers;
}
