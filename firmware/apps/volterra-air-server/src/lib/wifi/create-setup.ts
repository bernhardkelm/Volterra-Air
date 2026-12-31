import type { AccessRequest } from '@volterra/types';
import { createAccessManager } from '../access/access-manager.js';
import { applyAccessRequest, applyWifiCountry } from '../system.js';
import type { WifiBackend } from './backend.js';
import { WifiCountry } from './country.js';
import { FakeWifiBackend } from './fake-backend.js';
import { NetworkManagerBackend } from './network-manager.js';
import type { SetupDisplay } from './setup-display.js';
import { WifiSetup } from './setup-machine.js';

/** Account name the fake refuses, to see the failure on the page. */
const FAKE_REFUSED_USER = 'refused';
const SETUP_CODE = /^[0-9]{8}$/;

/** The setup and the country list its API needs. */
export interface WifiSetupBundle {
  setup: WifiSetup;
  country: WifiCountry;
}

/**
 * Pretends to set up an SSH account.
 *
 * @param {AccessRequest} request - User name and password
 * @returns {Promise<void>} - Rejects for FAKE_REFUSED_USER
 */
function fakeAccess(request: AccessRequest): Promise<void> {
  return request.userName === FAKE_REFUSED_USER
    ? Promise.reject(new Error('refused by the fake'))
    : Promise.resolve();
}

/**
 * Reads the fixed hotspot code from `VOLTERRA_SETUP_CODE`, for devices without matrices to show
 * a random one.
 *
 * @returns {string | null} - Eight digits, null when the code should be random
 */
function readFixedCode(): string | null {
  const code = process.env.VOLTERRA_SETUP_CODE?.trim() ?? '';
  if (code === '') {
    return null;
  }
  if (!SETUP_CODE.test(code)) {
    console.warn('VOLTERRA_SETUP_CODE must have 8 digits, using a random code');
    return null;
  }
  console.warn('Wi-Fi setup: the hotspot uses the fixed code from VOLTERRA_SETUP_CODE');
  return code;
}

/**
 * Creates the Wi-Fi setup for the `VOLTERRA_WIFI_SETUP` environment variable: `networkmanager`
 * on the system image, `fake` for development, off for anything else.
 *
 * @param {SetupDisplay} display - Shows the setup on the matrices
 * @returns {WifiSetupBundle | null} - Null when the feature is off
 */
export function createWifiSetup(display: SetupDisplay): WifiSetupBundle | null {
  const mode = process.env.VOLTERRA_WIFI_SETUP?.trim() ?? '';
  if (mode === '') {
    return null;
  }
  if (mode !== 'networkmanager' && mode !== 'fake') {
    console.warn('VOLTERRA_WIFI_SETUP must be "networkmanager" or "fake", Wi-Fi setup is off');
    return null;
  }
  const fake = mode === 'fake';
  const backend: WifiBackend = fake ? new FakeWifiBackend() : new NetworkManagerBackend();
  const country = new WifiCountry(fake ? () => Promise.resolve() : applyWifiCountry);
  const applyAccess = fake ? fakeAccess : createAccessManager(applyAccessRequest);
  const fixedCode = readFixedCode();
  return { setup: new WifiSetup({ backend, display, country, applyAccess, fixedCode }), country };
}
