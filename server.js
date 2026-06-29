const express = require('express'); // 导入 express 模块
const mysql = require('mysql2'); // 使用 mysql2 代替 mysql，提高兼容性
const path = require('path'); // 导入 path 模块
const WebSocket = require('ws'); // 导入 WebSocket 模块
const dotenv = require('dotenv');  // 读取环境变量
const cors = require('cors'); // 允许跨域请求
const jwt = require('jsonwebtoken'); // 导入 jsonwebtoken 模块

const SECRET_KEY = 'mdfsogihrcasgo'; // 定义 JWT 密钥

// 读取环境变量
dotenv.config();

const app = express();
const httpServer = require('http').createServer(app); // 创建 HTTP 服务器
const wss = new WebSocket.Server({ server: httpServer }); // 创建 WebSocket 服务器

app.use(cors());
app.use(express.json()); // 使用内置的 JSON 解析

// 用于存储用户的 WebSocket 连接
const userSockets = {};

// 监听 WebSocket 连接
wss.on('connection', (ws) => {
    console.log('\x1b[93mWebSocket连接\x1b[0m ');

    // 监听 WebSocket 消息
    ws.on('message', async (message) => {
        const data = JSON.parse(message); // 解析 JSON 数据
        console.log('\x1b[93mWebSocket接收消息\x1b[0m :', data);

        // 当用户连接时，保存用户ID到连接
        if (data.type === 'connectUser') {
            const userId = data.id; // 例如，可以通过消息中指定的ID
            userSockets[userId] = ws; // 存储用户ID和其WebSocket连接
            ws.id = userId; // 方便后续使用

            return; // 结束当前函数
        }

        // 检查消息的类型
        if (data.type === 'msg') {
            const { from, to, text } = data;

            try {
                // 查询目标用户信息
                const [recipient] = await db.promise().query('SELECT id FROM users WHERE id = ?', [to]);

                // 检查用户是否存在
                if (recipient.length > 0) {
                    const currentTime = new Date().toLocaleString(); // 获取当前时间并格式化
                    // const [sender] = await db.promise().query('SELECT username FROM users WHERE id = ?', [from]);   // 查询发送者用户名
                    // const senderName = sender[0].username;    //提取发送者用户名
                    // 向目标用户发送消息
                    const recipientSocket = userSockets[to];    // 获取目标用户的WebSocket连接
                    if (recipientSocket && recipientSocket.readyState === WebSocket.OPEN) {  // 检查目标用户是否连接
                        recipientSocket.send(JSON.stringify({ type:'msg', from, text, time: currentTime }));
                    } else {
                        console.log('\x1b[31m   ERROR   \x1b[0m: 接收者未连接');
                    }
                } else {
                    console.log('\x1b[31m   ERROR   \x1b[0m: 用户不存在');
                }
            } catch (error) {
                console.error('数据库操作发生错误:', error);
            }
        }

        // 当识别到身份时设置用户在线状态
        if (data.type === 'identity') {
            const userId = data.id;
            userSockets[userId] = ws; // 更新用户连接
            ws.id = userId; // 设置连接的ID
            const [user] = await db.promise().query('SELECT username FROM users WHERE id = ?', [userId]); // 查询用户名
                if (user.length > 0) {
                    const username = user[0].username;
                    console.log(`用户  \x1b[35m${username}\x1b[0m  已连接`);
                }
                else {
                    console.log('\x1b[31m   ERROR   \x1b[0m: 用户不存在');
                }
        }
    });

    // 监听 WebSocket 关闭
    ws.on('close', () => {
        console.log('\x1b[93mWebSocket关闭\x1b[0m ');
        // 处理用户断开连接的逻辑
        for (let userId in userSockets) {
            if (userSockets[userId] === ws) {
                delete userSockets[userId]; // 删除该用户的连接
                console.log(`用户 ${userId} 已断开连接`);
                break;
            }
        }
    });
});

// 连接数据库
const db = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

// 连接到数据库
db.connect((err) => {
    if (err) {
        console.error('数据库连接失败:', err);
        return; // 不继续执行
    }
    console.log('数据库已连接!');
});

// 生成随机 ID
const generateRandomId = async () => {
    const id = Math.floor(10000000000 + Math.random() * 90000000000).toString();

    try {
        const [existingId] = await db.promise().query('SELECT id FROM users WHERE id = ?', [id]);
        if (existingId.length > 0) {
            return generateRandomId(); // 递归调用
        }
        return id; // 返回生成的ID
    } catch (error) {
        console.error('数据库操作发生错误:', error);
        throw error;
    }
};

// 生成 JWT 令牌
function generateToken(user) {
    return jwt.sign(user, SECRET_KEY, { expiresIn: '30d' });  // 30天过期
}

// 注册 API
app.post('/register', async (req, res) => {
    const { email, username, password } = req.body;
    console.log('\x1b[93m注册请求\x1b[0m :', req.body);

    try {
        const [existingEmail] = await db.promise().query('SELECT * FROM users WHERE email = ?', [email]);

        if (existingEmail.length > 0) {
            console.log('\x1b[31m   ERROR   \x1b[0m: 邮箱', email, '已被注册');
            return res.status(400).json({ error: '该邮箱已被注册' });
        }

        // 生成随机 ID
        const userId = await generateRandomId();

        await db.promise().query('INSERT INTO users (id, email, username, password) VALUES (?, ?, ?, ?)',
            [userId, email, username, password]);
        console.log('\x1b[32m   SUCCESS   \x1b[0m: 用户', `\x1b[34m${username}\x1b[0m`, '注册成功');
        return res.status(201).json({ message: '注册成功' });
    } catch (error) {
        console.log('\x1b[31m   ERROR   \x1b[0m: 数据库操作发生错误:', error);
        return res.status(500).json({ error: '注册失败，请重试' });
    }
});

// 登录 API
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    console.log('\x1b[93m登录请求\x1b[0m :', req.body);

    try {
        const [existingUser] = await db.promise().query('SELECT * FROM users WHERE email = ?', [email]);

        if (existingUser.length === 0) {
            console.log('\x1b[31m   ERROR   \x1b[0m: 邮箱', email, '未注册');
            return res.status(401).json({ error: '该邮箱未注册' });
        }

        const storedPassword = existingUser[0].password;  // 获取存储的密码
        const avatarUrl = existingUser[0].avatar_url;   // 获取头像 URL

        if (storedPassword !== password) {
            console.log('\x1b[31m   ERROR   \x1b[0m: 密码错误');
            return res.status(402).json({ error: '密码错误' });
        }

        const { id, username, type } = existingUser[0]; // 获取用户信息
        const token = generateToken({ id, username });  // 生成 JWT 令牌

        console.log('\x1b[32m   SUCCESS   \x1b[0m:用户', `\x1b[34m${username}\x1b[0m`, '登录成功');
        return res.status(200).json({
            message: '登录成功',
            id: id,
            username: username,
            isLoggedIn: true,
            token: token,
            type: type,
            imgUrl: avatarUrl
        });


    } catch (error) {
        console.log('\x1b[31m   ERROR   \x1b[0m: 数据库操作发生错误:', error);
        return res.status(500).json({ error: '登录失败，请重试' });
    }
});

// 验证 Token API
app.get('/protected', (req, res) => {
    const token = req.headers['authorization']?.split(' ')[1];
    console.log('\x1b[93mToken验证请求\x1b[0m :', req.body);

    if (!token) {
        console.log('\x1b[31m   ERROR   \x1b[0m: 没有提供Token');
        return res.status(403).send({ message: '没有提供Token' });
    }

    jwt.verify(token, SECRET_KEY, (err, decoded) => {
        if (err) {
            console.log('\x1b[31m   ERROR   \x1b[0m: 无效的Token');
            return res.status(401).send({ message: '无效的Token' });
        }

        console.log('\x1b[32m   SUCCESS   \x1b[0m: Token 验证成功');
        res.send({ message: '验证成功', userData: decoded });
    });
});

// ID获取用户名API
app.get('/api/IdName', (req, res) => {
    const from = req.query.from;

    // 使用 MySQL 查询
    const sql = 'SELECT username FROM users WHERE id = ?';

    db.query(sql, [from], (error, results) => {
        if (error) {
            console.error('查询错误:', error);
            return res.status(500).json({ message: '服务器内部错误' });
        }

        if (results.length > 0) {
            // 返回用户名
            res.json({ username: results[0].username });
        } else {
            res.status(404).json({ message: '用户不存在' });
            console.log('\x1b[31m   ERROR   \x1b[0m: 用户', from, '不存在');
        }
    });
});

// 服务器连接请求API
app.get('/api/serverConnect', (req, res) => {
    console.log('\x1b[93m接收到服务器连接请求\x1b[0m');
    res.json({ status: 'success' });
});

// 设置静态文件目录
app.use('/public', express.static(path.join(__dirname, 'public')));

// 启动服务器
const PORT = process.env.PORT || 9990;
httpServer.listen(PORT, () => {
    console.log(`服务器在 http://localhost:${PORT} 运行`);
});
