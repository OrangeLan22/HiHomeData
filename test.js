const express = require('express');
const cors = require('cors');

const app = express();

// 使用 CORS 中间件
app.use(cors({
    origin:'*', // 允许所有源访问
    credentials:true, // 允许携带cookie
    methods:['GET','POST','PUT','DELETE'], // 允许所有请求方法
})); // 允许所有源访问

app.options('*', cors()); // 处理跨域预检请求

// 其他中间件和路由
app.use(express.json());

//注册test路由api
app.get('/test', (req, res) => {
    res.send('Hello World!');
});

//使用http模块创建服务器并监听端口
const http = require('http');
const server = http.createServer(app);

const PORT = process.env.PORT || 9990;
app.listen(PORT, () => {
    console.log(`服务器在 http://localhost:${PORT} 运行`);
});
