from flask import Flask, render_template, jsonify
# Flaskクラスをインポートして、ウェブサーバーの基盤を作るのじゃ。

app = Flask(__name__)
# Flaskアプリケーションのインスタンスを作成するのじゃ。

@app.route('/')
def index():
    """
    メインページ（ゲーム画面）を表示するためのルートなのじゃ。
    """
    return render_template('index.html')

import json
import os

@app.route('/api/config')
def get_config():
    """
    data.json からゲーム設定を読み込んで返すAPIなのじゃ。
    """
    json_path = os.path.join(os.path.dirname(__file__), 'data.json')
    try:
        with open(json_path, 'r', encoding='utf-8') as f:
            config = json.load(f)
        return jsonify(config)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/log_score', methods=['POST'])
def log_score():
    """
    ゲーム終了時のスコア結果を scorelog.md に記録するAPIなのじゃ。
    """
    from flask import request
    data = request.json
    if not data:
        return jsonify({"error": "No data provided"}), 400
    
    import datetime
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    
    log_line = f"| {now} | {data.get('time', 0):.1f}s | Lv.{data.get('level', 1)} | {data.get('kills', 0)} | {data.get('score', 0)} |\n"
    
    log_path = os.path.join(os.path.dirname(__file__), 'scorelog.md')
    is_new = not os.path.exists(log_path)
    
    try:
        with open(log_path, 'a', encoding='utf-8') as f:
            if is_new:
                f.write("# ヴァンサバクローン スコア記録帳\n\n")
                f.write("| 日時 | 生存時間 | レベル | 討伐数 | スコア(仮) |\n")
                f.write("|---|---|---|---|---|\n")
            f.write(log_line)
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    # スクリプトが直接実行された場合にサーバーを起動するのじゃ。
    # デバッグモードをオンにして、コードの変更が即座に反映されるようにするのじゃ。
    app.run(debug=True, port=5000)
