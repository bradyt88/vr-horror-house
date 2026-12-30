// Task tracking and task logic.
//
// TASKS is data. Each task has an id, the room it lives in, a journal label and
// an optional hint. Logic for the three built-in tasks lives in TaskSystem;
// a new task can be added by adding an entry here and handling its
// interactable ids in handle(), or by giving the entry its own handlers.
// See README.md.

export const TASKS = [
  { id: 'bedroom', room: 'bedroom1', label: 'The bedroom lullaby', hint: 'A note in the bedroom upstairs talks about dolls.' },
  { id: 'kitchen', room: 'kitchen', label: "Grandmother's broth", hint: 'A recipe in the kitchen lists three jars.' },
  { id: 'attic', room: 'attic', label: 'The attic trunk', hint: 'A letter in the attic describes a lock.' },
];

const DOLL_ORDER = ['doll_window', 'doll_bed', 'doll_chair', 'doll_shelf'];
const JAR_ORDER = ['jar_salt', 'jar_pepper', 'jar_herbs'];
export const TRUNK_CODE = [4, 3, 8];

export class TaskSystem {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.done = new Set();
    this.dollProgress = 0;
    this.potProgress = 0;
    this.dials = [0, 0, 0];
    this.held = null;          // held jar id
    this.containers = { fridge: false, cupboard: false };
    this.lockerOpen = false;
    this.hasKey = false;
    this.clueGiven = false;
    this.keyTaken = false;
  }

  isDone(id) { return this.done.has(id); }
  get allDone() { return TASKS.every((t) => this.done.has(t.id)); }
  get completedCount() { return this.done.size; }

  complete(id) {
    if (this.done.has(id)) return;
    this.done.add(id);
    this.game.onTaskComplete(id);
    if (this.allDone && !this.clueGiven) {
      this.clueGiven = true;
      this.game.onClue();
    }
  }

  journalText() {
    const lines = TASKS.map((t) => (this.done.has(t.id) ? '[done]  ' : '[    ]  ') + t.label);
    if (this.clueGiven) lines.push('', this.hasKey ? 'You have the key. The back door.' : 'Read the message. Find what it describes.');
    else lines.push('', `Finished: ${this.done.size} of ${TASKS.length}`);
    return lines.join('\n');
  }

  /**
   * Handle interaction with a non-door interactable.
   * Returns a short result string for debugging/messages.
   */
  handle(it) {
    const g = this.game;
    const p = it.pos ? it.pos.toArray() : null;
    switch (it.kind) {
      case 'doll': {
        if (this.isDone('bedroom')) return 'already';
        if (DOLL_ORDER[this.dollProgress] === it.id) {
          this.dollProgress++;
          g.audio.play('chime', { position: p, wrong: false });
          g.pulseObject(it.group);
          if (this.dollProgress === DOLL_ORDER.length) {
            this.complete('bedroom');
            g.message('The music box clicks open and plays a few notes.');
          } else {
            g.message(`The doll's head turns. (${this.dollProgress} of 4)`);
          }
          return 'doll_ok';
        }
        this.dollProgress = 0;
        g.audio.play('chime', { position: p, wrong: true });
        g.message('The dolls fall silent. Something is wrong with the order.');
        return 'doll_wrong';
      }
      case 'music_box':
        g.message(this.isDone('bedroom') ? 'The music box is open. Its tune has stopped.' : 'The music box is locked. Four dolls sit around the room.');
        return 'music_box';
      case 'container': {
        const open = !this.containers[it.id];
        this.containers[it.id] = open;
        if (it.id === 'fridge') it.group.rotation.y = open ? -1.9 : 0;
        if (it.id === 'cupboard') it.group.rotation.y = open ? 1.9 : 0;
        g.audio.play('door', { position: p, close: !open });
        return open ? 'opened' : 'closed';
      }
      case 'jar': {
        if (it.hidden) return 'hidden';
        if (this.held) { g.message('You are already carrying something.'); return 'hands_full'; }
        if (it.used) { g.message('The jar is empty.'); return 'empty'; }
        this.held = it.id;
        g.holdObject(it);
        g.audio.play('pickup', { position: p });
        g.message(`You pick up the ${it.label.toLowerCase()}.`);
        return 'picked';
      }
      case 'pot': {
        if (this.isDone('kitchen')) { g.message('The broth is finished. The pot is still warm.'); return 'already'; }
        if (!this.held) { g.message('An empty pot. The recipe is on the wall.'); return 'empty_pot'; }
        const jarId = this.held;
        const jar = g.interactable(jarId);
        this.held = null;
        g.releaseHeld();
        if (JAR_ORDER[this.potProgress] === jarId) {
          this.potProgress++;
          jar.used = true;
          jar.group.visible = false;
          g.audio.play('pickup', { position: p });
          if (this.potProgress === JAR_ORDER.length) {
            this.complete('kitchen');
            g.message('The pot bubbles, though there is no fire.');
          } else g.message(`It sinks into the pot. (${this.potProgress} of 3)`);
          return 'pot_ok';
        }
        // wrong: everything returns
        this.potProgress = 0;
        for (const id of JAR_ORDER) { const j = g.interactable(id); j.used = false; j.group.visible = true; }
        jar.group.position.copy(jar.home);
        g.audio.play('chime', { position: p, wrong: true });
        g.message('The pot spits it back. The jars are back where they were.');
        return 'pot_wrong';
      }
      case 'dial': {
        if (this.isDone('attic')) return 'already';
        this.dials[it.index] = (this.dials[it.index] + 1) % 10;
        g.world.dialPanels[it.index].redraw(String(this.dials[it.index]), { fontSize: 150, align: 'center', style: 'dark' });
        g.audio.play('dial', { position: p });
        return 'dial';
      }
      case 'trunk': {
        if (this.isDone('attic')) { g.message('The trunk is open and empty.'); return 'already'; }
        if (this.dials.every((d, i) => d === TRUNK_CODE[i])) {
          it.lid.rotation.x = 0; it.lid.position.z = -0.25; it.lid.position.y = 0.8;
          g.audio.play('unlock', { position: p });
          this.complete('attic');
          g.message('The trunk unlocks. Inside there is nothing but dust.');
          return 'trunk_open';
        }
        g.audio.play('locked', { position: p });
        g.message(`The lock holds. The dials read ${this.dials.join(' ')}.`);
        return 'trunk_locked';
      }
      case 'toolbox': {
        it.lid.position.y = 0.4;
        g.audio.play('locked', { position: p });
        g.message('Rusted nails and a broken hammer. No key.');
        setTimeout(() => { it.lid.position.y = 0.27; }, 2500);
        return 'toolbox';
      }
      case 'locker': {
        if (!this.clueGiven) {
          g.audio.play('locked', { position: p });
          g.message('The locker is sealed with a heavy padlock. It will not budge.');
          return 'locker_sealed';
        }
        if (!this.lockerOpen) {
          this.lockerOpen = true;
          it.door.rotation.y = -1.8;
          g.world.key.visible = true;
          g.audio.play('unlock', { position: p });
          g.message('The padlock hangs open. Something glints inside.');
          return 'locker_opened';
        }
        if (!this.hasKey && !this.keyTaken) return this.handle(g.interactable('key'));
        g.message('The locker is empty now.');
        return 'locker_empty';
      }
      case 'key': {
        if (!this.clueGiven || !this.lockerOpen) return 'key_unavailable';
        this.hasKey = true;
        this.keyTaken = true;
        it.group.visible = false;
        g.audio.play('pickup', { position: p });
        g.message('You take the back door key.');
        g.updateJournal();
        return 'key_taken';
      }
    }
    return 'none';
  }

  dropHeld() {
    if (!this.held) return;
    const jar = this.game.interactable(this.held);
    this.held = null;
    this.game.releaseHeld();
    jar.group.position.copy(jar.home);
  }
}
