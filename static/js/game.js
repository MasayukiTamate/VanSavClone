/**
 * ヴァンサバクローン：メインゲームロジック (game.js)
 * オブジェクト指向で設計していくのじゃ！
 */

class Game {
    /**
     * ゲームクラスのコンストラクタなのじゃ。
     */
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.width = this.canvas.width;
        this.height = this.canvas.height;

        this.lastTime = 0;
        this.timer = 0;
        this.duration = 300; // 5分間

        // ゲーム状態フラグ
        this.isGameOver = false;
        this.isLevelingUp = false;
        this.levelUpChoices = [];

        // 初期化待ちのフラグ
        this.initialized = false;

        // サーバーから設定を取得するのじゃ
        fetch('/api/config')
            .then(res => res.json())
            .then(data => {
                this.config = data;
                this.initGame();
                this.initialized = true;
                console.log("データの読み込みが完了したのじゃ！");
            })
            .catch(err => console.error("設定の読み込みに失敗したぞい:", err));
    }

    /**
     * データの読み込み完了後にゲームを初期化するのじゃ。
     */
    initGame() {
        // プレイヤーの初期化
        this.player = new Player(
            this.width / 2,
            this.height / 2,
            this.config.player.speed,
            this.config.player.hp
        );

        this.resetGameState();

        // マウス座標の管理
        this.mouse = { x: this.width / 2, y: this.height / 2 };
        window.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - rect.left;
            this.mouse.y = e.clientY - rect.top;
        });

        // クリックイベント（レベルアップ選択用）
        this.canvas.addEventListener('click', (e) => {
            if (this.isLevelingUp) {
                const rect = this.canvas.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const clickY = e.clientY - rect.top;
                this.handleLevelUpClick(clickX, clickY);
            }
        });

        // キーボードでのリトライ
        window.addEventListener('keydown', (e) => {
            if (this.isGameOver && (e.key === 'r' || e.key === 'R')) {
                console.log("Rキーが押されたのじゃ！リスタートするぞい！");
                this.resetGame();
            }
        });

        // ゲームループの開始
        requestAnimationFrame((time) => {
            this.lastTime = time;
            this.loop(time);
        });
    }

    /**
     * ゲームの状態をリセットするのじゃ。
     */
    resetGameState() {
        this.timer = 0;
        this.enemies = [];
        this.enemySpawnTimer = 0;
        this.currentWave = 1;
        this.xpGems = [];
        this.weapons = [];
        this.enemiesKilled = 0; // 討伐数を追跡するぞい
        this.enemyKillCounts = {
            goblin: 0,
            wolf: 0,
            boar: 0,
            wizard: 0,
            boss_goblin: 0
        };
        this.inventory = [{ id: 'whip', name: '鞭', type: 'weapon' }]; // 初期装備
        this.weapons.push(new Whip(this.player, this.config.weapons.whip));
        this.playerProjectiles = [];
        this.enemyProjectiles = [];
        this.isGameOver = false;
        this.resultLogged = false; // 二重ログ防止
        this.isLevelingUp = false;
        this.levelUpChoices = [];

        // プレイヤーの値を初期値に戻すのじゃ
        this.player.x = this.width / 2;
        this.player.y = this.height / 2;
        this.player.hp = this.config.player.hp;
        this.player.maxHp = this.config.player.hp;
        this.player.level = 1;
        this.player.xp = 0;
        this.player.nextLevelXP = 10;
        if (document.getElementById('hp')) {
            document.getElementById('hp').innerText = Math.floor(this.player.hp);
        }
    }

    /**
     * ゲーム全体をリスタートするのじゃ。
     */
    resetGame() {
        this.resetGameState();
        // リスタート時に時間をリセットして、巨大なdeltaTimeが発生しないようにするぞい
        this.lastTime = performance.now();
        console.log("リスタート完了！もう一度挑戦なのじゃ！");
    }

    /**
     * メインゲームループなのじゃ。
     */
    loop(timeStamp) {
        // deltaTimeの計算は最初に行うのじゃ
        const deltaTime = timeStamp - this.lastTime;
        this.lastTime = timeStamp;

        if (!this.initialized) {
            requestAnimationFrame((time) => this.loop(time));
            return;
        }

        // ポーズ中（レベルアップやゲームオーバー）でも描画は行うが更新は止めるのじゃ
        if (this.isGameOver || this.isLevelingUp) {
            this.draw();
            requestAnimationFrame((time) => this.loop(time));
            return;
        }

        this.update(deltaTime);
        this.draw();

        requestAnimationFrame((time) => this.loop(time));
    }

    /**
     * ゲーム状態の更新なのじゃ。
     */
    update(deltaTime) {
        this.timer += deltaTime / 1000;
        this.player.update(this.mouse, deltaTime);

        // ウェーブ管理（1分ごとにステップアップ）
        const newWave = Math.min(5, Math.floor(this.timer / 60) + 1);
        if (newWave !== this.currentWave) {
            this.currentWave = newWave;
            console.log(`ウェーブ ${this.currentWave} 開始なのじゃ！`);
        }

        // 敵の生成ロジック
        this.enemySpawnTimer += deltaTime;
        const spawnInterval = Math.max(200, 1000 - (this.currentWave - 1) * 200);
        if (this.enemySpawnTimer > spawnInterval) {
            this.spawnEnemy();
            this.enemySpawnTimer = 0;
        }

        // 武器の更新
        this.weapons.forEach(weapon => {
            weapon.update(deltaTime, this.enemies, (proj) => {
                this.playerProjectiles.push(proj);
            });
        });

        // プレイヤーの弾の更新
        for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
            const p = this.playerProjectiles[i];
            p.update(deltaTime);
            for (let j = this.enemies.length - 1; j >= 0; j--) {
                const enemy = this.enemies[j];
                if (p.checkCollision(enemy)) {
                    enemy.hp -= p.damage;
                    p.hitCount++;
                    if (p.hitCount >= p.maxHits) {
                        this.playerProjectiles.splice(i, 1);
                        break;
                    }
                    if (enemy.hp <= 0) {
                        // 敵を倒した時に経験値オーブを生成するのじゃ
                        this.enemiesKilled++;

                        // 種類別にカウントするのじゃ
                        if (enemy instanceof Goblin) this.enemyKillCounts.goblin++;
                        else if (enemy instanceof Wolf) this.enemyKillCounts.wolf++;
                        else if (enemy instanceof Boar) this.enemyKillCounts.boar++;
                        else if (enemy instanceof Wizard) this.enemyKillCounts.wizard++;

                        this.spawnXPGem(enemy.x, enemy.y, enemy.xpValue || 1);
                        this.enemies.splice(j, 1);
                    }
                }
            }
            if (p && (p.x < 0 || p.x > this.width || p.y < 0 || p.y > this.height)) {
                if (this.playerProjectiles[i] === p) this.playerProjectiles.splice(i, 1);
            }
        }

        // 経験値オーブの更新
        for (let i = this.xpGems.length - 1; i >= 0; i--) {
            const gem = this.xpGems[i];
            gem.update(this.player, deltaTime);
            if (gem.isCollected) {
                this.player.gainXP(gem.xp);
                this.xpGems.splice(i, 1);
                // レベルアップ判定
                if (this.player.xp >= this.player.nextLevelXP) {
                    this.levelUp();
                }
            }
        }

        // 敵の更新
        this.enemies.forEach((enemy, index) => {
            enemy.update(this.player, deltaTime);
            const dx = enemy.x - this.player.x;
            const dy = this.player.y - enemy.y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < enemy.radius + this.player.radius) {
                // 無敵時間中でなければダメージを受けるのじゃ
                if (this.player.invincibleTimer <= 0) {
                    let damage = enemy.contactDamage;
                    if (this.player.damageReduction) {
                        damage = Math.max(1, damage - (this.player.damageReduction * 2));
                    }
                    this.player.hp -= damage;
                    this.player.invincibleTimer = 300; // 0.3秒の無敵時間

                    if (document.getElementById('hp')) {
                        document.getElementById('hp').innerText = Math.max(0, Math.floor(this.player.hp));
                    }
                    if (this.player.hp <= 0) {
                        this.player.hp = 0;
                        this.isGameOver = true;
                        console.log("ゲームオーバーなのじゃ...");
                        this.logFinalScore(); // ログを送信するのじゃ！
                    }
                }
            }
        });

        // 敵の弾の更新
        for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
            const p = this.enemyProjectiles[i];
            p.x += p.vx;
            p.y += p.vy;

            // プレイヤーとの衝突判定
            const dx = p.x - this.player.x;
            const dy = p.y - this.player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 5 + this.player.radius) {
                if (this.player.invincibleTimer <= 0) {
                    this.player.hp -= 10; // 弾のダメージ
                    this.player.invincibleTimer = 300;
                    this.enemyProjectiles.splice(i, 1);
                    if (document.getElementById('hp')) {
                        document.getElementById('hp').innerText = Math.max(0, Math.floor(this.player.hp));
                    }
                    continue;
                }
            }

            if (p.x < 0 || p.x > this.width || p.y < 0 || p.y > this.height) {
                this.enemyProjectiles.splice(i, 1);
            }
        }

        const minutes = Math.floor(this.timer / 60);
        const seconds = Math.floor(this.timer % 60);
        if (document.getElementById('timer')) {
            document.getElementById('timer').innerText = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        }
    }

    /**
     * ゲームオーバー時の処理なのじゃ。
     */
    gameOver() {
        this.isGameOver = true;
    }

    /**
     * 敵をランダムな位置に生成するのじゃ。
     */
    spawnEnemy() {
        let x, y;
        const edge = Math.floor(Math.random() * 4);
        if (edge === 0) { x = Math.random() * this.width; y = -20; }
        else if (edge === 1) { x = Math.random() * this.width; y = this.height + 20; }
        else if (edge === 2) { x = -20; y = Math.random() * this.height; }
        else { x = this.width + 20; y = Math.random() * this.height; }

        const rand = Math.random();
        let config;

        // ゴブリンが狼を2匹引き連れる新パターンの実装じゃ！
        const spawnGoblinLeadPack = (ex, ey) => {
            this.enemies.push(new Goblin(ex, ey, this.config.enemies.goblin));
            // ゴブリンの後ろに狼を2匹配置するのじゃ
            this.enemies.push(new Wolf(ex + 25, ey + 25, this.config.enemies.wolf));
            this.enemies.push(new Wolf(ex - 25, ey + 25, this.config.enemies.wolf));
        };

        // 設定の確認
        const usePacks = this.config.features && this.config.features.packSpawning;

        if (this.currentWave === 1) {
            config = this.config.enemies.goblin;
            this.enemies.push(new Goblin(x, y, config));
        } else if (this.currentWave === 2) {
            if (rand < 0.7) {
                // ゴブリンがメインの時に、群れ設定があれば狼を引き連れるのじゃ
                if (usePacks && Math.random() < 0.4) {
                    spawnGoblinLeadPack(x, y);
                } else {
                    config = this.config.enemies.goblin;
                    this.enemies.push(new Goblin(x, y, config));
                }
            } else {
                this.enemies.push(new Wolf(x, y, this.config.enemies.wolf));
            }
        } else if (this.currentWave === 3) {
            if (rand < 0.5) {
                if (usePacks && Math.random() < 0.4) {
                    spawnGoblinLeadPack(x, y);
                } else {
                    this.enemies.push(new Wolf(x, y, this.config.enemies.wolf));
                }
            } else {
                config = this.config.enemies.boar;
                this.enemies.push(new Boar(x, y, config));
            }
        } else if (this.currentWave === 4) {
            if (rand < 0.4) {
                config = this.config.enemies.boar;
                this.enemies.push(new Boar(x, y, config));
            } else {
                config = this.config.enemies.wizard;
                this.enemies.push(new Wizard(x, y, config, (ex, ey, vx, vy) => {
                    this.enemyProjectiles.push({ x: ex, y: ey, vx: vx, vy: vy });
                }));
            }
        } else {
            if (rand < 0.3) {
                if (usePacks && Math.random() < 0.3) spawnGoblinLeadPack(x, y);
                else this.enemies.push(new Goblin(x, y, this.config.enemies.goblin));
            }
            else if (rand < 0.5) {
                this.enemies.push(new Wolf(x, y, this.config.enemies.wolf));
            }
            else if (rand < 0.8) this.enemies.push(new Boar(x, y, this.config.enemies.boar));
            else this.enemies.push(new Wizard(x, y, this.config.enemies.wizard, (ex, ey, vx, vy) => {
                this.enemyProjectiles.push({ x: ex, y: ey, vx: vx, vy: vy });
            }));
        }
    }

    /**
     * 経験値オーブを生成するのじゃ。
     */
    spawnXPGem(x, y, xp) {
        this.xpGems.push(new XPGem(x, y, xp));
    }

    /**
     * レベルアップ時の処理なのじゃ。
     */
    levelUp() {
        this.player.level++;
        this.player.xp -= this.player.nextLevelXP;
        this.player.nextLevelXP = Math.floor(this.player.nextLevelXP * 1.2);

        // 選択肢の生成
        this.isLevelingUp = true;
        this.generateLevelUpChoices();

        // 今回のレベルアップでは回復はナシじゃ！シビアにいくぞい
    }

    /**
     * レベルアップの選択肢をランダムに作成するのじゃ。
     */
    generateLevelUpChoices() {
        const pool = [
            { type: 'weapon', id: 'cross', name: '十字架', desc: '往復する攻撃なのじゃ' },
            { type: 'weapon', id: 'garlic', name: 'にんにく', desc: '自分の周りにバリアを張るぞい' },
            { type: 'weapon', id: 'axe', name: '斧', desc: '上空へ投げつけるのじゃ' },
            { type: 'item', id: 'shoes', name: '靴', desc: '移動速度がアップするぞい' },
            { type: 'item', id: 'armor', name: '鎧', desc: '受けるダメージが減るのじゃ' },
            { type: 'item', id: 'heart', name: 'ハート', desc: '最大HPがアップするぞい' }
        ];

        // シャッフルして3つ選ぶのじゃ
        const shuffled = pool.sort(() => 0.5 - Math.random());
        this.levelUpChoices = shuffled.slice(0, 3);
    }

    /**
     * レベルアップ画面でのクリック判定なのじゃ。
     */
    handleLevelUpClick(x, y) {
        const cardW = 200;
        const cardH = 300;
        const spacing = 40;
        const startX = (this.width - (cardW * 3 + spacing * 2)) / 2;
        const startY = (this.height - cardH) / 2;

        for (let i = 0; i < this.levelUpChoices.length; i++) {
            const cx = startX + i * (cardW + spacing);
            if (x > cx && x < cx + cardW && y > startY && y < startY + cardH) {
                this.applyChoice(this.levelUpChoices[i]);
                this.isLevelingUp = false;
                break;
            }
        }
    }

    /**
     * 選んだパワーアップをプレイヤーに適用するのじゃ。
     */
    applyChoice(choice) {
        console.log(`${choice.name} を選んだのじゃ！`);

        if (choice.type === 'weapon') {
            const existingWeapon = this.weapons.find(w => w.id === choice.id);
            if (existingWeapon) {
                // 既に持っている場合はレベルアップなのじゃ
                existingWeapon.levelUp();
            } else {
                // 新しく取得する場合なのじゃ
                let newW;
                if (choice.id === 'cross') newW = new Cross(this.player, this.config.weapons.cross);
                else if (choice.id === 'garlic') newW = new Garlic(this.player, this.config.weapons.garlic);
                else if (choice.id === 'axe') newW = new Axe(this.player, this.config.weapons.axe);

                if (newW) {
                    this.weapons.push(newW);
                    this.inventory.push({ id: choice.id, name: choice.name, type: 'weapon' });
                }
            }
        } else if (choice.type === 'item') {
            if (choice.id === 'shoes') this.player.speed += 0.5;
            else if (choice.id === 'armor') this.player.damageReduction = (this.player.damageReduction || 0) + 1;
            else if (choice.id === 'heart') {
                this.player.maxHp += 20;
                this.player.hp += 20;
            }

            const existingItem = this.inventory.find(i => i.id === choice.id);
            if (!existingItem) {
                this.inventory.push({ id: choice.id, name: choice.name, type: 'item' });
            }
        }
    }

    /**
     * スコアをサーバーに送信してログを残すのじゃ。
     */
    logFinalScore() {
        if (this.resultLogged) return;
        this.resultLogged = true;

        const totalScore = Math.floor(this.timer * 10 + this.player.level * 100 + this.enemiesKilled * 5);
        const data = {
            time: this.timer,
            level: this.player.level,
            kills: this.enemiesKilled,
            score: totalScore
        };

        fetch('/api/log_score', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        })
            .then(response => response.json())
            .then(result => console.log("スコアが記録されたのじゃ！", result))
            .catch(error => console.error("ログ保存エラーなのじゃ:", error));
    }

    /**
     * 描画処理なのじゃ。
     */
    draw() {
        this.ctx.clearRect(0, 0, this.width, this.height);

        if (this.isGameOver) {
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
            this.ctx.fillRect(0, 0, this.width, this.height);
            this.ctx.fillStyle = '#ff3333';
            this.ctx.font = 'bold 50px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.fillText("GAME OVER", this.width / 2, this.height / 2 - 100);

            this.ctx.fillStyle = '#ffffff';
            this.ctx.font = '24px Arial';
            this.ctx.fillText("--- 戦績の内訳なのじゃ ---", this.width / 2, this.height / 2 - 40);
            this.ctx.font = '20px Arial';
            this.ctx.fillText(`生存時間: ${Math.floor(this.timer)}秒`, this.width / 2, this.height / 2 - 10);
            this.ctx.fillText(`最終レベル: Lv.${this.player.level}`, this.width / 2, this.height / 2 + 15);
            this.ctx.fillText(`エネミー合計討伐数: ${this.enemiesKilled}体`, this.width / 2, this.height / 2 + 40);

            // 内訳を表示
            this.ctx.font = '16px Arial';
            this.ctx.fillStyle = '#bbb';
            const breakdown = `(ゴブリン:${this.enemyKillCounts.goblin} 狼:${this.enemyKillCounts.wolf} 猪:${this.enemyKillCounts.boar} 魔導士:${this.enemyKillCounts.wizard})`;
            this.ctx.fillText(breakdown, this.width / 2, this.height / 2 + 65);

            const totalScore = Math.floor(this.timer * 10 + this.player.level * 100 + this.enemiesKilled * 5);
            this.ctx.fillStyle = '#ffff00';
            this.ctx.font = 'bold 24px Arial';
            this.ctx.fillText(`最終スコア: ${totalScore}`, this.width / 2, this.height / 2 + 110);

            this.ctx.fillStyle = '#fff';
            this.ctx.font = '18px Arial';
            this.ctx.fillText("『R』キーを押してリトライするのじゃ！", this.width / 2, this.height / 2 + 180);
            this.ctx.textAlign = 'left';
            return;
        }

        if (this.isLevelingUp) {
            // 背景を少し暗くするのじゃ
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            this.ctx.fillRect(0, 0, this.width, this.height);

            this.ctx.fillStyle = '#fff';
            this.ctx.font = '30px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.fillText("レベルアップ！アイテムを選んでおくれ", this.width / 2, 100);

            // カードの描画
            const cardW = 200;
            const cardH = 300;
            const spacing = 40;
            const startX = (this.width - (cardW * 3 + spacing * 2)) / 2;
            const startY = (this.height - cardH) / 2;

            this.levelUpChoices.forEach((choice, i) => {
                const cx = startX + i * (cardW + spacing);

                // カードの背景
                this.ctx.fillStyle = '#333';
                this.ctx.fillRect(cx, startY, cardW, cardH);
                this.ctx.strokeStyle = '#00ffff';
                this.ctx.lineWidth = 2;
                this.ctx.strokeRect(cx, startY, cardW, cardH);

                // テキスト
                this.ctx.fillStyle = '#00ffff';
                this.ctx.font = '20px Arial';
                this.ctx.fillText(choice.name, cx + cardW / 2, startY + 50);

                this.ctx.fillStyle = '#fff';
                this.ctx.font = '14px Arial';
                // 簡易的な改行処理
                this.ctx.fillText(choice.desc, cx + cardW / 2, startY + 150);
            });

            this.ctx.textAlign = 'left';
            return;
        }

        // 経験値オーブを描画
        this.xpGems.forEach(gem => gem.draw(this.ctx));

        this.ctx.fillStyle = '#fff';
        this.ctx.font = '20px Arial';
        this.ctx.fillText(`ウェーブ: ${this.currentWave}  Lv: ${this.player.level}`, 10, 80);

        // 装備アイテム一覧の表示
        this.ctx.font = '14px Arial';
        this.ctx.fillStyle = '#00ffff';
        this.ctx.fillText("【獲得アイテム】", 10, 110);
        this.inventory.forEach((item, index) => {
            this.ctx.fillStyle = (item.type === 'weapon') ? '#fff' : '#00ff00';
            let levelStr = "";
            if (item.type === 'weapon') {
                const w = this.weapons.find(w => w.id === item.id);
                if (w) levelStr = ` Lv.${w.level}`;
            }
            this.ctx.fillText(`・${item.name}${levelStr}`, 15, 130 + index * 20);
        });

        // 経験値バーの描画
        const barWidth = this.width - 20;
        this.ctx.fillStyle = '#333';
        this.ctx.fillRect(10, 10, barWidth, 10);
        this.ctx.fillStyle = '#00ffff';
        const xpProgress = (this.player.xp / this.player.nextLevelXP) * barWidth;
        this.ctx.fillRect(10, 10, xpProgress, 10);

        this.enemies.forEach(enemy => enemy.draw(this.ctx));
        this.ctx.fillStyle = '#ff0';
        this.enemyProjectiles.forEach(p => {
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.closePath();
        });
        this.playerProjectiles.forEach(p => p.draw(this.ctx));
        this.weapons.forEach(weapon => weapon.draw(this.ctx));
        this.player.draw(this.ctx);
    }
}

/**
 * 経験値オーブクラスなのじゃ。
 */
class XPGem {
    constructor(x, y, xp) {
        this.x = x;
        this.y = y;
        this.xp = xp;
        this.radius = 4;
        this.color = '#00ffff';
        this.isAttracted = false;
        this.isCollected = false;
        this.speed = 0;
    }
    update(player, deltaTime) {
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // プレイヤーの吸い込み範囲（とりあえず100に設定）
        if (dist < 100) this.isAttracted = true;

        if (this.isAttracted) {
            this.speed += 0.5;
            const angle = Math.atan2(dy, dx);
            this.x += Math.cos(angle) * this.speed;
            this.y += Math.sin(angle) * this.speed;
            if (dist < player.radius) this.isCollected = true;
        }
    }
    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();
    }
}

class Player {
    constructor(x, y, speed, hp) {
        this.x = x;
        this.y = y;
        this.radius = 15;
        this.color = '#00ff00';
        this.speed = speed;
        this.hp = hp;
        this.maxHp = hp;
        this.level = 1;
        this.xp = 0;
        this.nextLevelXP = 10;
        this.direction = 1;
        this.keys = {};
        this.invincibleTimer = 0; // 無敵時間タイマーなのじゃ
        window.addEventListener('keydown', (e) => this.keys[e.key] = true);
        window.addEventListener('keyup', (e) => this.keys[e.key] = false);
    }

    gainXP(amount) {
        this.xp += amount;
    }

    update(mouse, deltaTime) {
        // 無敵時間の更新なのじゃ
        if (this.invincibleTimer > 0) {
            this.invincibleTimer -= deltaTime;
        }

        let dx = 0;
        let dy = 0;
        if (this.keys['ArrowUp'] || this.keys['w']) dy -= 1;
        if (this.keys['ArrowDown'] || this.keys['s']) dy += 1;
        if (this.keys['ArrowLeft'] || this.keys['a']) dx -= 1;
        if (this.keys['ArrowRight'] || this.keys['d']) dx += 1;

        if (dx !== 0 || dy !== 0) {
            const angle = Math.atan2(dy, dx);
            this.x += Math.cos(angle) * this.speed;
            this.y += Math.sin(angle) * this.speed;
            if (dx !== 0) this.direction = dx > 0 ? 1 : -1;
        } else {
            const mdx = mouse.x - this.x;
            const mdy = mouse.y - this.y;
            const dist = Math.sqrt(mdx * mdx + mdy * mdy);
            if (dist > 5) {
                const angle = Math.atan2(mdy, mdx);
                this.x += Math.cos(angle) * this.speed;
                this.y += Math.sin(angle) * this.speed;
                if (mdx !== 0) this.direction = mdx > 0 ? 1 : -1;
            }
        }
        this.x = Math.max(this.radius, Math.min(800 - this.radius, this.x));
        this.y = Math.max(this.radius, Math.min(600 - this.radius, this.y));
    }

    draw(ctx) {
        // 無敵時間中は点滅させて被ダメージをわかりやすくするぞい
        if (this.invincibleTimer > 0 && Math.floor(Date.now() / 100) % 2 === 0) {
            return;
        }
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();
    }
}

class Enemy {
    constructor(x, y, config) {
        this.x = x;
        this.y = y;
        this.radius = config.radius;
        this.color = config.color;
        this.speed = config.speed;
        this.hp = config.hp;
        this.contactDamage = config.damage;
        this.xpValue = config.xpValue || 1;
    }
    update(player, deltaTime) {
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const angle = Math.atan2(dy, dx);
        this.x += Math.cos(angle) * this.speed;
        this.y += Math.sin(angle) * this.speed;
    }
    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();
    }
}

class Goblin extends Enemy {
    constructor(x, y, config) { super(x, y, config); }
}

class Wolf extends Enemy {
    constructor(x, y, config) { super(x, y, config); }
}

class Boar extends Enemy {
    constructor(x, y, config) {
        super(x, y, config);
        this.isCharging = false;
        this.chargeTimer = 0;
        this.chargeCoolDown = 0;
    }
    update(player, deltaTime) {
        if (this.isCharging) {
            this.chargeTimer -= deltaTime;
            // deltaTimeを使用して、どのPCでも同じ速さで突っ込むようにするぞい
            const moveStep = this.speed * 5 * (deltaTime / 10);
            this.x += Math.cos(this.chargeAngle) * moveStep;
            this.y += Math.sin(this.chargeAngle) * moveStep;

            if (this.chargeTimer <= 0) {
                this.isCharging = false;
                this.chargeCoolDown = 2000;
            }
            return;
        }

        if (this.chargeCoolDown > 0) this.chargeCoolDown -= deltaTime;

        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // 150px以内に近づいたら突進準備なのじゃ
        if (distance < 150 && this.chargeCoolDown <= 0) {
            this.isCharging = true;
            this.chargeTimer = 800; // 少し長めに突進して通り過ぎるようにするのじゃ
            this.chargeAngle = Math.atan2(dy, dx);
            return;
        }

        super.update(player, deltaTime);
    }
}

class Wizard extends Enemy {
    constructor(x, y, config, shootCallback) {
        super(x, y, config);
        this.shootCallback = shootCallback;
        this.shootTimer = 0;
        this.isBlinking = false;
    }
    update(player, deltaTime) {
        this.shootTimer += deltaTime;
        this.isBlinking = (this.shootTimer > 1500);
        if (this.shootTimer > 2000) {
            const dx = player.x - this.x;
            const dy = player.y - this.y;
            const angle = Math.atan2(dy, dx);
            // 自分の現在の座標を渡すのじゃ
            this.shootCallback(this.x, this.y, Math.cos(angle) * 3, Math.sin(angle) * 3);
            this.shootTimer = 0;
        }
    }
    draw(ctx) {
        if (this.isBlinking && Math.floor(Date.now() / 100) % 2 === 0) return;
        super.draw(ctx);
    }
}

class Weapon {
    constructor(player, config, id) {
        this.player = player;
        this.id = id;
        this.config = config;
        this.level = 1;
        this.timer = 0;
        this.updateStats();
    }
    updateStats() {
        // レベルに応じたステータス計算
        const grow = this.config.growth || {};
        const lvBonus = this.level - 1;
        this.damage = this.config.damage + (grow.damage || 0) * lvBonus;
        this.cooldown = Math.max(200, this.config.cooldown + (grow.cooldown || 0) * lvBonus);
        this.projectileCount = Math.floor(this.config.projectileCount + (grow.projectileCount || 0) * lvBonus);
    }
    levelUp() {
        this.level++;
        this.updateStats();
        console.log(`${this.config.name} がレベル ${this.level} に上がったぞい！`);
    }
    update(deltaTime, enemies, spawnCallback) {
        this.timer += deltaTime;
        if (this.timer >= this.cooldown) {
            this.attack(enemies, spawnCallback);
            this.timer = 0;
        }
    }
    attack(enemies, spawnCallback) { }
    draw(ctx) { }
}

class Whip extends Weapon {
    constructor(player, config) { super(player, config, 'whip'); }
    attack(enemies, spawnCallback) {
        // 数に応じて上下にずらすなどの処理
        for (let i = 0; i < this.projectileCount; i++) {
            const offset = (i - (this.projectileCount - 1) / 2) * 20;
            const whipX = this.player.x + (this.player.direction * 50);
            spawnCallback(new WhipProjectile(whipX, this.player.y + offset, this.player.direction, this.damage));
        }
    }
}

/**
 * 十字架 (Cross) - 往復する攻撃
 */
class Cross extends Weapon {
    constructor(player, config) { super(player, config, 'cross'); }
    attack(enemies, spawnCallback) {
        for (let i = 0; i < this.projectileCount; i++) {
            // 少しづつ角度をずらすのじゃ
            const angleOffset = (i - (this.projectileCount - 1) / 2) * 0.2;
            const speed = this.config.speed || 8;
            spawnCallback(new CrossProjectile(this.player.x, this.player.y, this.player.direction, this.damage, angleOffset, speed));
        }
    }
}

class CrossProjectile {
    constructor(x, y, dir, damage, angleOffset = 0, speed = 8) {
        this.x = x;
        this.y = y;
        this.startX = x;
        this.startY = y;
        const baseAngle = dir > 0 ? 0 : Math.PI;
        const angle = baseAngle + angleOffset;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.origVx = this.vx;
        this.origVy = this.vy;
        this.damage = damage;
        this.radius = 10;
        this.life = 5000; // 画面外に消えるまで時間を長くするのじゃ
        this.returning = false;
        this.rotation = 0;
        this.hitCount = 0;
        this.maxHits = 999;
    }
    update(deltaTime) {
        this.life -= deltaTime;
        this.rotation += 0.2; // くるくる回転させるのじゃ

        if (!this.returning) {
            this.x += this.vx;
            this.y += this.vy;
            const dx = this.x - this.startX;
            const dy = this.y - this.startY;
            if (Math.sqrt(dx * dx + dy * dy) > 300) {
                this.returning = true;
            }
        } else {
            // 徐々に反対方向に加速して、画面外へ飛んでいくのじゃ
            this.vx -= this.origVx * 0.05;
            this.vy -= this.origVy * 0.05;
            this.x += this.vx;
            this.y += this.vy;
        }
    }
    checkCollision(enemy) {
        const dx = enemy.x - this.x;
        const dy = enemy.y - this.y;
        return Math.sqrt(dx * dx + dy * dy) < enemy.radius + this.radius;
    }
    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);
        ctx.fillStyle = '#00ffff';
        // 十字架の形を少しカッコよく描くのじゃ
        ctx.fillRect(-this.radius, -3, this.radius * 2, 6);
        ctx.fillRect(-3, -this.radius, 6, this.radius * 2);
        ctx.restore();
    }
}

/**
 * にんにく (Garlic) - 周囲へのダメージエリア
 */
class Garlic extends Weapon {
    constructor(player, config) {
        super(player, config, 'garlic');
        this.baseRadius = 80;
    }
    updateStats() {
        super.updateStats();
        const grow = this.config.growth || {};
        const base = 80; // コンストラクタでの初期化順序の問題を避けるため直接定義するのじゃ
        this.radius = base + (grow.radius || 0) * (this.level - 1);
    }
    attack(enemies, spawnCallback) {
        enemies.forEach(enemy => {
            const dx = enemy.x - this.player.x;
            const dy = enemy.y - this.player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < this.radius + enemy.radius) {
                enemy.hp -= this.damage;
                const angle = Math.atan2(dy, dx);
                enemy.x += Math.cos(angle) * 5; // ノックバック
                enemy.y += Math.sin(angle) * 5;
            }
        });
    }
    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.player.x, this.player.y, this.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(200, 255, 200, ${0.1 + this.level * 0.05})`;
        ctx.lineWidth = 2 + this.level;
        ctx.stroke();
        ctx.closePath();
    }
}

/**
 * 斧 (Axe) - 放物線攻撃
 */
class Axe extends Weapon {
    constructor(player, config) { super(player, config, 'axe'); }
    attack(enemies, spawnCallback) {
        for (let i = 0; i < this.projectileCount; i++) {
            const vxOffset = (i - (this.projectileCount - 1) / 2) * 1.5;
            spawnCallback(new AxeProjectile(this.player.x, this.player.y, this.player.direction, this.damage, vxOffset));
        }
    }
}

class AxeProjectile {
    constructor(x, y, dir, damage, vxOffset = 0) {
        this.x = x;
        this.y = y;
        this.vx = dir * 4 + vxOffset;
        this.vy = -12;
        this.gravity = 0.5;
        this.damage = damage;
        this.radius = 12;
        this.life = 3000;
        this.hitCount = 0;
        this.maxHits = 999;
    }
    update(deltaTime) {
        this.life -= deltaTime;
        this.x += this.vx;
        this.y += this.vy;
        this.vy += this.gravity;
    }
    checkCollision(enemy) {
        const dx = enemy.x - this.x;
        const dy = enemy.y - this.y;
        return Math.sqrt(dx * dx + dy * dy) < enemy.radius + this.radius;
    }
    draw(ctx) {
        ctx.fillStyle = '#aaa';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
    }
}

class WhipProjectile {
    constructor(x, y, dir, damage) {
        this.x = x;
        this.y = y;
        this.dir = dir;
        this.width = 100;
        this.height = 30;
        this.damage = damage;
        this.life = 200;
        this.hitCount = 0;
        this.maxHits = 999;
    }
    update(deltaTime) { this.life -= deltaTime; }
    checkCollision(enemy) {
        if (this.life <= 0) return false;
        const left = this.x - this.width / 2;
        const right = this.x + this.width / 2;
        const top = this.y - this.height / 2;
        const bottom = this.y + this.height / 2;
        return (enemy.x + enemy.radius > left && enemy.x - enemy.radius < right &&
            enemy.y + enemy.radius > top && enemy.y - enemy.radius < bottom);
    }
    draw(ctx) {
        if (this.life <= 0) return;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.fillRect(this.x - this.width / 2, this.y - this.height / 2, this.width, this.height);
    }
}

window.onload = () => { new Game(); };
