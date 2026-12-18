// a real browser bundle: no bare imports, because nothing resolves them in a
// page. the host exposes its own React so hooks and context work
const React = window.__SHARKORD_REACT__;

const testable = (testId, label) => () =>
  React.createElement('div', { 'data-testid': testId }, label);

const DialogForm = () => {
  const { useDialog } = window.__SHARKORD_STORE__.hooks;
  const { updateDialog, closeDialog } = useDialog();
  const rename = () => updateDialog({ title: 'Review draft' });

  const viewProfile = () => {
    window.__SHARKORD_STORE__.actions.openUserProfile(2);
    closeDialog();
  };

  return React.createElement(
    'div',
    null,
    React.createElement('input', { 'aria-label': 'Draft' }),
    React.createElement('button', { onClick: rename }, 'Review'),
    React.createElement('button', { onClick: viewProfile }, 'View author'),
    React.createElement('button', { onClick: closeDialog }, 'Finish')
  );
};

// mirrors what a real plugin does: ask whether the user may run the action and
// disable the control rather than let the call fail
const ActionButtons = () => {
  const { useCanUse, useDialog } = window.__SHARKORD_STORE__.hooks;
  const { openDialog, isOpen } = useDialog();
  const showDraft = () => openDialog({
    title: 'Write draft',
    description: 'Plugin draft editor',
    content: React.createElement(DialogForm)
  });

  return React.createElement(
    'div',
    {
      'data-testid': 'e2e-plugin-actions',
      'data-granted': useCanUse('permission', 'ping'),
      'data-command': useCanUse('command', 'e2e-ping')
    },
    React.createElement(
      'button',
      {
        'data-testid': 'e2e-plugin-restricted-action',
        disabled: !useCanUse('action', 'e2e-restricted')
      },
      'restricted'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'e2e-plugin-open-action',
        'aria-expanded': isOpen,
        onClick: showDraft,
        disabled: !useCanUse('action', 'e2e-open')
      },
      'open'
    )
  );
};

// renders what the slot passed in, so a test can prove the props arrive and
// not merely that the component mounted
const ChatAction = ({ channelId, parentMessageId }) => {
  const { useComposer } = window.__SHARKORD_STORE__.hooks;
  const draft = useComposer(channelId, parentMessageId);
  const target = parentMessageId ? `thread:${parentMessageId}` : `channel:${channelId}`;

  const send = () => {
    const { actions } = window.__SHARKORD_STORE__;

    if (parentMessageId) {
      return actions.sendMessage(channelId, `Plugin reply to ${target}`, { parentMessageId });
    }

    return actions.sendMessage(channelId, `Plugin post to ${target}`);
  };

  return React.createElement(
    'button',
    { type: 'button', 'data-testid': 'e2e-plugin-chat-action-props', 'data-text': draft.text, onClick: send },
    target
  );
};

const ComposerControls = ({ channelId, parentMessageId }) => {
  const { useComposer } = window.__SHARKORD_STORE__.hooks;
  const draft = useComposer(channelId, parentMessageId);
  const other = useComposer(channelId, parentMessageId ? undefined : 1);
  const insert = () => {
    draft.insertText('<b>literal</b>');
    draft.focus();
  };
  const replace = () => draft.setText('first\nsecond');
  const target = parentMessageId ? 'thread' : 'main';
  const [attached, setAttached] = React.useState();
  const attach = async () => {
    const file = new File(['sample'], 'plugin.txt', { type: 'text/plain' });
    const result = await draft.addAttachment(file);

    setAttached(result);
  };
  const remove = () => draft.removeAttachment(draft.attachments[0].id);
  const removeFromOther = () => other.removeAttachment(draft.attachments[0].id);


  return React.createElement(
    'div',
    {
      'data-testid': `draft-${target}`,
      'data-text': draft.text,
      'data-empty': draft.isEmpty,
      'data-other': other.text,
      'data-files': JSON.stringify(draft.attachments),
      'data-attached': attached,
      'data-uploading': draft.isUploading,
      'data-other-files': other.attachments.length,
      hidden: true
    },
    React.createElement('button', { onClick: attach }, 'Attach'),
    React.createElement('button', { onClick: remove }, 'Remove'),
    React.createElement('button', { onClick: removeFromOther }, 'Remove other'),
    React.createElement('button', { onClick: draft.clearAttachments }, 'Discard'),
    React.createElement('button', { onClick: insert }, 'Insert'),
    React.createElement('button', { onClick: replace }, 'Replace'),
    React.createElement('button', { onClick: draft.clear }, 'Clear')
  );
};

const MessageAction = ({ messageId, channelId, parentMessageId }) =>
  React.createElement(
    'div',
    { 'data-testid': 'e2e-plugin-message-action' },
    `message:${messageId} channel:${channelId}`,
    parentMessageId && React.createElement('button', {
      onClick: () => window.__SHARKORD_STORE__.actions.replyToMessage(
        { channelId, messageId, parentMessageId },
        `quoted reply to ${messageId}`
      )
    }, 'Quote in thread')
  );

// decorates General only: a footer under every message makes rows taller, and
// the pagination specs scroll a channel of hundreds of them. gating on the
// channel is what a real plugin does with these props anyway
const MessageFooter = ({ messageId, channelId }) =>
  channelId === 1
    ? React.createElement(
        'div',
        { 'data-testid': 'e2e-plugin-message-footer' },
        `message:${messageId} channel:${channelId}`
      )
    : null;

const MemberListItem = ({ userId }) =>
  React.createElement(
    'span',
    { 'data-testid': 'e2e-plugin-member-item' },
    `user:${userId}`
  );

const UserPopoverAction = ({ userId }) =>
  React.createElement(
    'span',
    { 'data-testid': 'e2e-plugin-user-popover' },
    `user:${userId}`
  );

const ChannelHeader = ({ channelId }) =>
  React.createElement(
    'span',
    { 'data-testid': 'e2e-plugin-channel-header' },
    `channel:${channelId}`
  );

const UserSettings = () => {
  const { data, loading, save } = window.__SHARKORD_STORE__.hooks.useUserData();

  return React.createElement(
    'div',
    { 'data-testid': 'e2e-plugin-user-settings' },
    // its own node, so a test can read the stored value without also matching
    // the button's label
    React.createElement(
      'span',
      { 'data-testid': 'e2e-plugin-note' },
      loading ? 'loading' : String(data.note ?? 'empty')
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'e2e-plugin-save',
        onClick: () => save({ note: 'saved' })
      },
      'save'
    )
  );
};

const slotProps = (slot) => (props) =>
  React.createElement('span', {
    'data-testid': `slot-${slot}`,
    'data-props': JSON.stringify(props),
    hidden: true
  });

export const linkPreviews = [
  {
    id: 'projects',
    matches: url => url.hostname === 'projects.invalid',
    component: ({ url, channelId, userId }) => {
      if (url.pathname === '/broken') throw new Error('test preview failure');

      return React.createElement('span', { 'data-testid': 'project-preview' },
        `${url.pathname} in ${channelId} by ${userId}`
      );
    }
  }
];

export const messageRenderers = [
  {
    id: 'ticket',
    type: 'text',
    pattern: /TICKET-\d+/g,
    component: ({ text, channelId, userId }) =>
      React.createElement('span', { 'data-testid': 'ticket' }, `${text} in ${channelId} by ${userId}`)
  },
  {
    id: 'overlap',
    type: 'text',
    pattern: /TICKET|CKET|(?=empty)/g,
    component: () => React.createElement('span', null, 'unexpected overlap')
  },
  {
    id: 'broken',
    type: 'text',
    pattern: /BROKEN-21/g,
    component: () => { throw new Error('test renderer failure'); }
  },
  {
    id: 'example',
    type: 'link',
    matches: url => url.hostname === 'example.org' && url.pathname === '/ticket',
    component: ({ url, text }) =>
      React.createElement('a', { href: url.href, 'data-testid': 'ticket-link' }, `Open ${text}`)
  }
];

const Greeting = () => {
  const { greeting } = window.__SHARKORD_STORE__.hooks.useSettings();

  return React.createElement(
    'span',
    { 'data-testid': 'e2e-plugin-greeting' },
    String(greeting)
  );
};

export const components = {
  message_author: [slotProps('message_author')],
  message_before_content: [slotProps('message_before_content')],
  category_header: [slotProps('category_header')],
  channel_banner: [slotProps('channel_banner')],
  channel_empty_state: [slotProps('channel_empty_state')],
  user_profile: [slotProps('user_profile')],
  user_controls: [slotProps('user_controls')],
  voice_channel_header: [slotProps('voice_channel_header')],
  voice_overlay: [slotProps('voice_overlay')],
  composer_above: [slotProps('composer_above'), ComposerControls],
  member_list_header: [slotProps('member_list_header')],
  server_dropdown: [slotProps('server_dropdown')],
  // the topbar is on screen for the whole session, unlike chat_actions which
  // needs a channel open first
  topbar_right: [
    testable('e2e-plugin-topbar', 'topbar'),
    ActionButtons,
    Greeting
  ],
  chat_actions: [testable('e2e-plugin-chat-action', 'chat action'), ChatAction],
  message_actions: [MessageAction],
  message_footer: [MessageFooter],
  member_list_item: [MemberListItem],
  user_popover: [UserPopoverAction],
  channel_header: [ChannelHeader],
  user_settings: [UserSettings]
};

export const tabs = [
  {
    id: 'e2e-tab',
    label: 'E2E Tab',
    component: testable('e2e-plugin-tab', 'tab content')
  }
];

const VoiceDevices = () => {
  const { useVoiceDevices } = window.__SHARKORD_STORE__.hooks;
  const devices = useVoiceDevices();
  const output = devices.playbackId;
  const [accepted, setAccepted] = React.useState('');

  const select = () => {
    const inputSaved = devices.setMicrophone('headset-mic');
    const outputSaved = devices.setPlayback('headset-output');

    setAccepted(String(inputSaved && outputSaved));
  };

  const invalid = () => {
    setAccepted(String(devices.setMicrophone('headset-output') || devices.setPlayback('missing')));
  };

  return React.createElement(
    'div',
    { 'data-testid': 'plugin-voice-devices' },
    React.createElement('button', { onClick: select }, 'Select headset'),
    React.createElement('button', { onClick: invalid }, 'Invalid devices'),
    React.createElement('button', { onClick: devices.refresh }, 'Refresh devices'),
    React.createElement('output', null, JSON.stringify({
      inputs: devices.microphones.map(device => device.label),
      outputs: devices.playbackDevices.map(device => device.label),
      selection: [devices.microphoneId, devices.playbackId, output],
      accepted
    }))
  );
};

const PluginAudio = () => {
  const { useAudio } = window.__SHARKORD_STORE__.hooks;
  const audio = useAudio(35);

  const play = () => {
    // silent PCM sample for real browser playback
    const sample = atob('UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==');
    const bytes = Uint8Array.from(sample, char => char.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'audio/wav' });

    audio.play(blob, { loop: true });
  };

  return React.createElement(
    'div',
    { 'data-testid': 'plugin-audio' },
    React.createElement('button', { onClick: play }, 'Play sample'),
    React.createElement('button', { onClick: audio.stop }, 'Stop sample'),
    React.createElement('output', null, audio.playing ? 'playing' : String(audio.enabled))
  );
};

const VoiceControls = () => {
  const { useVoiceControls } = window.__SHARKORD_STORE__.hooks;
  const voice = useVoiceControls();
  const [status, setStatus] = React.useState('');

  const join = async (id) => {
    const joined = await voice.join(id);

    setStatus(joined ? 'joined' : 'refused');
  };

  const button = (label, onClick) => React.createElement('button', { onClick }, label);

  return React.createElement(
    'div',
    { 'data-testid': 'plugin-voice-controls' },
    button('Join call', () => join(2)),
    button('Join text', () => join(1)),
    button('Leave call', voice.leave),
    button('Mute mic', () => voice.setMicMuted(true)),
    button('Unmute mic', () => voice.setMicMuted(false)),
    button('Deafen', () => voice.setSoundMuted(true)),
    button('Restore audio', () => voice.setSoundMuted(false)),
    button('Quiet mic', () => voice.setUserVolume(2, 35)),
    button('Quiet screen', () => voice.setUserVolume(2, 15, 'screen')),
    React.createElement('output', null, `${status} ${voice.getUserVolume(2)}/${voice.getUserVolume(2, 'screen')}`)
  );
};

const NavigationPage = () => {
  const { useClientEvent } = window.__SHARKORD_STORE__.hooks;

  useClientEvent('message:created', ({ id }) => {
    document.documentElement.dataset.pageMessage = String(id);
  });

  const { useToast } = window.__SHARKORD_STORE__.hooks;
  const toast = useToast();
  const id = React.useRef();
  const [result, setResult] = React.useState('');
  const start = () => {
    id.current = toast.loading('Importing tracks', { description: 'Please wait' });
  };
  const finish = () => toast.success('Import complete', {
    id: id.current,
    duration: 10000,
    action: { label: 'Undo import', onClick: () => setResult('Undone') }
  });
  const dismiss = () => toast.dismiss(id.current);
  const flood = () => {
    let count = 0;

    for (let i = 0; i < 6; i++) {
      if (toast.info('Import notice')) count++;
    }

    setResult(String(count));
  };

  return React.createElement(
    'div',
    { 'data-testid': 'e2e-plugin-page' },
    'navigation page',
    React.createElement(VoiceControls),
    React.createElement(PluginAudio),
    React.createElement(VoiceDevices),
    React.createElement('button', { onClick: start }, 'Start import'),
    React.createElement('button', { onClick: finish }, 'Finish import'),
    React.createElement('button', { onClick: dismiss }, 'Dismiss import'),
    React.createElement('button', { onClick: flood }, 'Send burst'),
    React.createElement('output', { 'data-testid': 'toast-result' }, result)
  );
};

export const pages = [
  {
    id: 'navigation',
    label: 'Navigation',
    component: NavigationPage
  }
];

// a fresh id on every mount catches remounts even when cleanup worked
export const Background = () => {
  const { dataset } = document.documentElement;
  const { usePush, useClientEvent } = window.__SHARKORD_STORE__.hooks;

  useClientEvent('navigation:changed', ({ activePluginPage, selectedChannelId }) => {
    dataset.destination = activePluginPage?.pageId ?? String(selectedChannelId);
  });

  useClientEvent('message:created', ({ id }) => {
    dataset.lastMessage = String(id);
  });

  usePush(({ value }) => {
    dataset.backgroundPush = value;
  });

  useClientEvent('message:deleted', ({ messageId, parentMessageId }) => {
    dataset.deleted = `${messageId} in ${parentMessageId}`;
  });

  // appended rather than replaced, so a test sees every event and their order
  const append = (key, value) => {
    dataset[key] = dataset[key] ? `${dataset[key]},${value}` : value;
  };

  useClientEvent('category:created', ({ name }) => append('categoryEvents', `created ${name}`));
  useClientEvent('category:updated', ({ name }) => append('categoryEvents', `updated ${name}`));
  useClientEvent('category:deleted', () => append('categoryEvents', 'deleted'));
  useClientEvent('connection:lost', () => append('connection', 'lost'));
  useClientEvent('connection:restored', () => append('connection', 'restored'));

  React.useEffect(() => {
    dataset.backgroundId = crypto.randomUUID();

    return () => {
      delete dataset.backgroundId;
      delete dataset.backgroundPush;
      delete dataset.destination;
      delete dataset.lastMessage;
    };
  }, [dataset]);

  return null;
};

const menuItem = (label) => ({
  id: 'inspect',
  label,
  onSelect: (target) => {
    document.documentElement.dataset.menuTarget = JSON.stringify(target);
  }
});

const saved = new Set();

export const contextMenus = {
  message_context_menu: [
    { ...menuItem('Inspect message'), visible: ({ messageId }) => messageId === 1 },
    { ...menuItem('Unavailable'), id: 'disabled', disabled: ({ channelId }) => channelId === 1 },
    { ...menuItem('Hidden'), id: 'hidden', visible: () => false },
    {
      id: 'save',
      label: ({ messageId }) => saved.has(messageId) ? 'Unsave' : 'Save',
      icon: ({ messageId }) => React.createElement('span', { 'data-testid': 'menu-icon' }, messageId),
      onSelect: ({ messageId }) => {
        if (saved.has(messageId)) {
          saved.delete(messageId);
        } else {
          saved.add(messageId);
        }
      }
    },
    { ...menuItem('Saved only'), id: 'saved', visible: ({ messageId }) => saved.has(messageId) },
    { ...menuItem('Save copy'), id: 'copy', disabled: ({ messageId }) => saved.has(messageId) },
    { ...menuItem(() => '  '), id: 'blank' }
  ],
  attachment_context_menu: [{ ...menuItem('Inspect file'), visible: ({ messageId }) => !saved.has(messageId) }],
  user_context_menu: [menuItem('Inspect member')],
  category_context_menu: [menuItem('Inspect category')],
  voice_participant_context_menu: [menuItem('Inspect participant')],
  channel_context_menu: [menuItem('Inspect channel')]
};
