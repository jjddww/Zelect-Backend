# Zelect Backend

Zelect 커머스 앱의 REST API 서버입니다. 상품 탐색·검색, 회원 인증, 장바구니, 주문·배송 조회와 PortOne V2 테스트 결제를 제공합니다.

- **기술 스택** — TypeScript, Node.js, Express, MySQL, JWT, OpenAPI/Swagger UI, PortOne V2
- **아키텍처** — 도메인별 모듈에서 Controller, Service, Repository로 HTTP 요청 처리, 업무 로직, DB 접근을 분리했습니다.
- **주요 구현** — MySQL 트랜잭션과 행 잠금으로 주문 시 재고를 예약하고 만료된 예약을 해제합니다. 결제 웹훅을 받으면 PortOne의 최신 상태를 조회해 주문에 반영하고, 이미 처리한 결제의 재고가 다시 차감되지 않도록 합니다.

## 로컬 실행

Node.js 22 이상과 npm, MySQL 8 이상과 `mysql` CLI가 필요합니다. 상품 조회부터 장바구니 확인까지는 앱 설치나 PortOne 계정 없이 Swagger UI에서 테스트할 수 있습니다.

```sh
git clone https://github.com/jjddww/Zelect-Backend.git
cd Zelect-Backend
npm ci
cp .env.example .env
```

`.env`의 `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`를 로컬 테스트용 MySQL에 맞추고, `JWT_SECRET`에 로컬에서 사용할 임의의 긴 문자열을 입력합니다. 초기화 SQL과 맞도록 `DB_NAME=zelect`를 사용합니다. 아래 API 예제에서는 PortOne 자격 증명을 비워 둡니다.

### DB 초기화 순서

> **데이터 삭제 주의** — `schema.sql`은 대상 MySQL 서버에 기존 `zelect` 데이터베이스가 있으면 삭제합니다. 아래 명령은 `zelect`가 없는 별도의 로컬 테스트용 인스턴스에서만 실행하세요.

1. 기본 스키마와 마이그레이션을 적용합니다. 아래 접속 정보는 `.env`와 맞추고, DB 및 테이블 생성 권한이 있는 MySQL 계정을 사용합니다. `260821_user_auth_migration.sql`의 회원 컬럼은 현재 `schema.sql`에 이미 반영되어 있습니다.

   ```sh
   cat src/database/schema.sql \
       src/database/260813_migration.sql \
       src/database/260827_like_cart_migration.sql \
       src/database/260827_order_migration.sql \
       src/database/260903_portone_payment_migration.sql \
     | mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p
   ```

2. 샘플 카테고리, 브랜드, 상품, 옵션을 넣습니다. 콘솔에 `Seed Complete`가 표시되는지 확인합니다.

   ```sh
   npm run db:seed
   ```

3. 추천 브랜드 테이블을 초기화합니다. `260812_migration.sql`은 브랜드 ID `1`을 참조하므로 샘플 데이터 입력 후에 실행합니다.

   ```sh
   mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p < src/database/260812_migration.sql
   ```

### 서버 시작

```sh
npm run dev
```

[Swagger UI](http://localhost:3000/api-docs/)에서 API 명세를 확인하고 각 요청의 **Try it out → Execute**로 테스트할 수 있습니다. `npm run docs:validate`로 OpenAPI 명세와 코드에 등록된 29개 API 작업의 일치 여부도 확인할 수 있습니다.

## PortOne 없이 테스트하기

### 1. 상품 상세 조회

`GET /api/products/{productId}`에서 `productId`에 `1`을 넣습니다. `200 OK` 응답의 `data.product.options`에서 `status`가 `ACTIVE`이고 `stockQuantity`가 1 이상인 옵션의 `id`를 확인합니다. 아래 예시는 샘플 상품의 옵션 ID `1`을 사용합니다.

### 2. 테스트 계정 생성

`POST /api/users/signup`에 아래 JSON을 보내고 `201 Created`를 확인합니다. 이미 생성한 계정이라면 로그인으로 넘어갑니다.

```json
{
  "loginId": "zelect_demo",
  "email": "zelect_demo@example.com",
  "password": "ZelectDemo123!",
  "name": "Demo User",
  "phone": "01000000000",
  "address": "Demo address"
}
```

### 3. 로그인 및 토큰 설정

`POST /api/users/login`에 아래 JSON을 보냅니다. `200 OK` 응답의 `data.accessToken` 값을 Swagger UI 상단 **Authorize**에 붙여넣습니다. Postman에서 실행할 경우 `Authorization: Bearer <accessToken>` 헤더를 사용합니다.

```json
{
  "loginId": "zelect_demo",
  "password": "ZelectDemo123!"
}
```

### 4. 장바구니에 담고 확인

`POST /api/cart/items`에 아래 JSON을 보냅니다. 다른 옵션을 선택했다면 `productOptionId`를 1단계에서 확인한 옵션 ID로 바꿉니다.

```json
{
  "productOptionId": 1,
  "quantity": 1
}
```

`201 Created` 응답에서 `data.cartItemId`, `data.productOptionId`, `data.quantity`를 확인합니다. 이어서 같은 토큰으로 `GET /api/cart`를 호출하면 `data.items`에서 추가된 옵션과 수량을 확인할 수 있습니다. 같은 옵션을 다시 담으면 재고 범위 내에서 수량이 합산됩니다.

### 주문·결제 테스트 범위

주문 생성 응답에는 PortOne 상점 ID와 채널 키가 포함됩니다. 결제 승인·상태 동기화·취소에 필요한 테스트 자격 증명과 웹훅 검증에 필요한 서명용 시크릿은 별도로 설정합니다. 실제 설정값은 로컬 `.env`에 보관합니다.
