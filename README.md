# AutoFit Full Stack Website - SQL Server Version

This version saves all customers, orders, parts, and receipt data in Microsoft SQL Server.

## 1) Open this folder in VS Code

Use the folder that contains:

- server.js
- package.json
- public/
- database/schema.sql
- .env

## 2) Edit `.env`

Open `.env` and set your SQL Server name.

From your screenshot, it may be:

```env
DB_SERVER=WIN-6TGMQB1FPAQ
DB_NAME=AutoFitDB
DB_TRUSTED=true
PORT=3000
```

If you use SQL login instead of Windows Authentication:

```env
DB_TRUSTED=false
DB_USER=sa
DB_PASSWORD=your_password
DB_SERVER=localhost
DB_NAME=AutoFitDB
```

## 3) Install packages

```bash
npm install
```

## 4) Start project

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## 5) Check data in SQL Server

Open SSMS / Azure Data Studio and run:

```sql
USE AutoFitDB;
SELECT * FROM customers;
SELECT * FROM orders;
SELECT * FROM order_items;
SELECT * FROM parts;
```

## Important

Do not use `AUTOINCREMENT` in SQL Server. SQL Server uses:

```sql
IDENTITY(1,1)
```

The backend automatically creates `AutoFitDB` and all required tables when you run `npm start`.
