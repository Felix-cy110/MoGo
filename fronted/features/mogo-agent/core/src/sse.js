export const createSseDecoder = onEvent => {
  let buffer = '';
  let eventName = '';
  let dataLines = [];

  const dispatch = () => {
    if (!eventName && dataLines.length === 0) return;
    onEvent({
      event: eventName || 'message',
      data: dataLines.join('\n'),
    });
    eventName = '';
    dataLines = [];
  };

  const consumeLine = line => {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const separator = line.indexOf(':');
    const field = separator === -1 ? line : line.slice(0, separator);
    let value = separator === -1 ? '' : line.slice(separator + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    if (field === 'data') dataLines.push(value);
  };

  return Object.freeze({
    push: chunk => {
      buffer += chunk;
      while (true) {
        const newline = buffer.indexOf('\n');
        if (newline === -1) return;
        let line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        consumeLine(line);
      }
    },
    finish: () => {
      if (buffer) {
        consumeLine(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer);
        buffer = '';
      }
      dispatch();
    },
  });
};
