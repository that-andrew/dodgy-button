/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */

import {DodgyButton} from '../runaway-button';

import {fixture, assert} from '@open-wc/testing';
import {html} from 'lit/static-html.js';

suite('runaway-button', () => {
  test('is defined', () => {
    const el = document.createElement('runaway-button');
    assert.instanceOf(el, DodgyButton);
  });

  test('renders with default values', async () => {
    const el = await fixture(html`<runaway-button></runaway-button>`);
    assert.shadowDom.equal(
      el,
      `
      <h1>Hello, World!</h1>
      <button part="button">Click Count: 0</button>
      <slot></slot>
    `
    );
  });

  test('renders with a set name', async () => {
    const el = await fixture(html`<runaway-button name="Test"></runaway-button>`);
    assert.shadowDom.equal(
      el,
      `
      <h1>Hello, Test!</h1>
      <button part="button">Click Count: 0</button>
      <slot></slot>
    `
    );
  });

  test('handles a click', async () => {
    const el = (await fixture(html`<runaway-button></runaway-button>`)) as DodgyButton;
    const button = el.shadowRoot!.querySelector('button')!;
    button.click();
    await el.updateComplete;
    assert.shadowDom.equal(
      el,
      `
      <h1>Hello, World!</h1>
      <button part="button">Click Count: 1</button>
      <slot></slot>
    `
    );
  });

  test('styling applied', async () => {
    const el = (await fixture(html`<runaway-button></runaway-button>`)) as DodgyButton;
    await el.updateComplete;
    assert.equal(getComputedStyle(el).paddingTop, '16px');
  });
});
