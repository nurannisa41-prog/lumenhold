// screens.js — title / pause / game-over / victory overlays.
// The title sits over a live orbiting diorama of the world; the end screens
// show the run's score and a restart prompt.

export class Screens {
  constructor(doc) {
    this.doc = doc;
    this.title = doc.getElementById('screen-title');
    this.pause = doc.getElementById('screen-pause');
    this.over = doc.getElementById('screen-over');
    this.win = doc.getElementById('screen-win');
    this.overTitle = doc.getElementById('over-title');
    this.overScore = doc.getElementById('over-score');
    this.overReason = doc.getElementById('over-reason');
    this.winScore = doc.getElementById('win-score');
    this.winStats = doc.getElementById('win-stats');
  }

  showOnly(which) {
    for (const [name, el] of [['title', this.title], ['pause', this.pause], ['over', this.over], ['win', this.win]]) {
      el.classList.toggle('hidden', name !== which);
    }
  }
  hideAll() { this.showOnly(null); }

  showTitle() { this.showOnly('title'); }
  showPause() { this.showOnly('pause'); }
  showGameOver(reason, score) {
    this.overTitle.textContent = 'THE LIGHT WENT OUT';
    this.overReason.textContent = reason;
    this.overScore.textContent = `SCORE ${score}`;
    this.showOnly('over');
  }
  showVictory(score, stats) {
    this.winScore.textContent = `SCORE ${score}`;
    this.winStats.textContent = stats;
    this.showOnly('win');
  }
}
