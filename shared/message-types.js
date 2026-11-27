export const ACTIONS = Object.freeze({
    // Content-script allowed actions
    GET_CONTENT_CONFIG: 'getContentConfig',
    SEND_IMAGE: 'sendImage',

    // Trusted extension UI actions (popup / options only)
    GET_SETTINGS: 'getSettings',
    SAVE_SETTINGS: 'saveSettings',
    TEST_CONNECTION: 'testConnection',
    GET_PROXY_STATUS: 'getProxyStatus',
    UPDATE_PROXY_SETTINGS: 'updateProxySettings',
    REBUILD_CONTEXT_MENUS: 'rebuildContextMenus',

    // Background -> Content script push actions
    TRIGGER_SEND: 'triggerSend',
    SEND_MEDIA_URL: 'sendMediaUrl',
    SHOW_TOAST: 'showToast',
    CONTENT_CONFIG_UPDATED: 'contentConfigUpdated'
});

export const CONTENT_ALLOWED_ACTIONS = new Set([
    ACTIONS.GET_CONTENT_CONFIG,
    ACTIONS.SEND_IMAGE
]);

export const TRUSTED_UI_ACTIONS = new Set([
    ACTIONS.GET_SETTINGS,
    ACTIONS.SAVE_SETTINGS,
    ACTIONS.TEST_CONNECTION,
    ACTIONS.GET_PROXY_STATUS,
    ACTIONS.UPDATE_PROXY_SETTINGS,
    ACTIONS.REBUILD_CONTEXT_MENUS
]);

