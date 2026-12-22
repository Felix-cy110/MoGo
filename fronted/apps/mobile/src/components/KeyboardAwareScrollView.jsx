import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Keyboard, Platform, ScrollView, TextInput } from 'react-native';

const BOTTOM_MARGIN = 24;
const TOP_MARGIN = 12;

export const KeyboardScrollContext = createContext(null);

export default function KeyboardAwareScrollView({
  children,
  onScroll,
  onLayout,
  onTouchEndCapture,
  contentContainerStyle,
  style,
  ...props
}) {
  const scrollRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const focusedNodeRef = useRef(null);
  const keyboardTopRef = useRef(null);
  const frameRef = useRef(null);

  const getFocusedTarget = useCallback(
    () =>
      focusedNodeRef.current || TextInput.State?.currentlyFocusedInput?.() || null,
    [],
  );

  const scrollToFocused = useCallback(() => {
    frameRef.current = null;
    const scrollNode = scrollRef.current;
    const explicitNode = focusedNodeRef.current;
    const inputNode =
      explicitNode || TextInput.State?.currentlyFocusedInput?.() || null;
    if (!scrollNode?.measureInWindow || !inputNode?.measureInWindow) return;

    const measureAndScroll = () => {
      scrollNode.measureInWindow((_sx, scrollY, _sw, scrollHeight) => {
        if (getFocusedTarget() !== inputNode || scrollHeight <= 0) return;
        inputNode.measureInWindow((_ix, inputY, _iw, inputHeight) => {
          if (getFocusedTarget() !== inputNode) return;
          const viewportBottom = scrollY + scrollHeight;
          const visibleBottom =
            keyboardTopRef.current != null
              ? Math.min(viewportBottom, keyboardTopRef.current)
              : viewportBottom;
          const inputBottom = inputY + inputHeight + BOTTOM_MARGIN;

          if (inputBottom > visibleBottom) {
            const nextY = Math.max(
              0,
              scrollOffsetRef.current + (inputBottom - visibleBottom),
            );
            scrollOffsetRef.current = nextY;
            scrollRef.current?.scrollTo?.({ y: nextY, animated: true });
          } else if (inputY < scrollY + TOP_MARGIN) {
            const nextY = Math.max(
              0,
              scrollOffsetRef.current - (scrollY + TOP_MARGIN - inputY),
            );
            scrollOffsetRef.current = nextY;
            scrollRef.current?.scrollTo?.({ y: nextY, animated: true });
          }
        });
      });
    };

    if (explicitNode) {
      measureAndScroll();
      return;
    }

    // Avoid scrolling a background Page when focus lives inside an open Modal.
    const innerView = scrollNode.getInnerViewRef?.();
    if (innerView && typeof inputNode.measureLayout === 'function') {
      inputNode.measureLayout(innerView, measureAndScroll, () => {});
      return;
    }
    measureAndScroll();
  }, [getFocusedTarget]);

  const scheduleScrollToFocused = useCallback(() => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(scrollToFocused);
  }, [scrollToFocused]);

  useEffect(() => {
    const handleShow = event => {
      const screenY = event?.endCoordinates?.screenY;
      if (typeof screenY === 'number') keyboardTopRef.current = screenY;
      if (getFocusedTarget()) scheduleScrollToFocused();
    };
    const handleHide = () => {
      keyboardTopRef.current = null;
    };
    const subscriptions = [
      Keyboard.addListener('keyboardDidShow', handleShow),
      Keyboard.addListener('keyboardDidHide', handleHide),
    ];
    if (Platform.OS === 'ios') {
      subscriptions.push(
        Keyboard.addListener('keyboardWillShow', handleShow),
        Keyboard.addListener('keyboardWillHide', handleHide),
      );
    }
    return () => {
      if (frameRef.current != null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, [getFocusedTarget, scheduleScrollToFocused]);

  const focusInput = useCallback(
    node => {
      focusedNodeRef.current = node;
      if (node) scheduleScrollToFocused();
    },
    [scheduleScrollToFocused],
  );

  const blurInput = useCallback(node => {
    if (focusedNodeRef.current === node) focusedNodeRef.current = null;
  }, []);

  const contextValue = useMemo(
    () => ({ focusInput, blurInput }),
    [focusInput, blurInput],
  );

  const handleScroll = useCallback(
    event => {
      const y = event?.nativeEvent?.contentOffset?.y;
      if (typeof y === 'number') scrollOffsetRef.current = y;
      onScroll?.(event);
    },
    [onScroll],
  );

  const handleLayout = useCallback(
    event => {
      if (getFocusedTarget() && keyboardTopRef.current != null) {
        scheduleScrollToFocused();
      }
      onLayout?.(event);
    },
    [getFocusedTarget, onLayout, scheduleScrollToFocused],
  );

  const handleTouchEndCapture = useCallback(
    event => {
      if (keyboardTopRef.current != null) {
        scheduleScrollToFocused();
      }
      onTouchEndCapture?.(event);
    },
    [onTouchEndCapture, scheduleScrollToFocused],
  );

  return (
    <KeyboardScrollContext.Provider value={contextValue}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        scrollEventThrottle={16}
        {...props}
        style={style}
        contentContainerStyle={contentContainerStyle}
        onScroll={handleScroll}
        onLayout={handleLayout}
        onTouchEndCapture={handleTouchEndCapture}
      >
        {children}
      </ScrollView>
    </KeyboardScrollContext.Provider>
  );
}
