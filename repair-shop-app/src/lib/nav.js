// Tiny in-memory navigator: a tab plus a stack of screens on top of it.
// Scroll position is remembered per level so going back lands where you were.
const listeners = new Set();
const tabScroll = {};

const key = () => Math.random().toString(36).slice(2);
const scrollY = () => {
  try {
    return window.scrollY || 0;
  } catch {
    return 0;
  }
};

export const nav = {
  tab: 'home',
  stack: [],
  get current() {
    return this.stack[this.stack.length - 1] || { name: this.tab, params: {}, key: 'tab-' + this.tab };
  },
  push(name, params = {}) {
    rememberScroll();
    this.stack = [...this.stack, { name, params, key: key() }];
    emit(0);
  },
  replace(name, params = {}) {
    this.stack = [...this.stack.slice(0, -1), { name, params, key: key() }];
    emit(0);
  },
  back() {
    if (this.stack.length) {
      this.stack = this.stack.slice(0, -1);
      const top = this.stack[this.stack.length - 1];
      emit(top ? top.scroll || 0 : tabScroll[this.tab] || 0);
      return true;
    }
    if (this.tab !== 'home') {
      this.tab = 'home';
      emit(tabScroll.home || 0);
      return true;
    }
    return false;
  },
  go(tab) {
    rememberScroll();
    const same = tab === this.tab && !this.stack.length;
    this.tab = tab;
    this.stack = [];
    emit(same ? 0 : tabScroll[tab] || 0);
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

function rememberScroll() {
  const top = nav.stack[nav.stack.length - 1];
  if (top) top.scroll = scrollY();
  else tabScroll[nav.tab] = scrollY();
}

function emit(y) {
  listeners.forEach((f) => f());
  requestAnimationFrame(() => {
    try {
      window.scrollTo(0, y);
    } catch {}
  });
}
