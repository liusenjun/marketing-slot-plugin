# 参数化规格 · Parameterized Specs

> 券面与 CTA 的完整节点结构（尺寸/填充/圆角/描边/阴影/模糊/文字属性）。
> 这些生成**可编辑节点**；机器可读版为 rules/*.json。日期：2026-10-23

## 券面（@资源位固有-3张券）

- [div] @资源位固有-3张券  726×580
  - [div] 容器 26180  726×580 | bg=rgba(255,255,255,0.31) | r=54 | backdrop=blur(61px)
    - [div] 券  662×160 | bg=linear-gradient(137deg, rgba(255,229,69,0.75) 0%, rgba(255,1 | r=44 | shadow
      - [div] 数字  286×107
        - [div] 容器 25963  
          - [span] 5  font=Uni Sans 100.0 900 #FFFFFF
          - [div] 容器 25960  
            - [div] 编组 16  46×29 | r=16 | border=1 #FFFFFF
              - [span] 折  font=PingFang SC 21.84 500 #FFFFFF
            - [span] 折  font=MFYuanHei 42.0 None #FFFFFF
      - [img] 分割  1×88
      - [div] 容器文案 25964  
        - [span] 快送优惠券  font=MFYuanHei 48.0 None #FFFFFF
        - [span] *规则详见优惠券列表  font=PingFang SC 24.0 None #FFFFFF
      - [div] 容器 25920  192×107
        - [div] 矩形 2279  236×142 | bg=linear-gradient(145deg, #FFB153 1%, #FF8E07 100%)
    - [div] 券  662×160 | bg=linear-gradient(137deg, rgba(255,229,69,0.75) 0%, rgba(255,1 | r=44 | shadow
      - [div] 数字  286×107
        - [div] 容器 25963  
          - [span] 7  font=Uni Sans 100.0 900 #FFFFFF
          - [div] 容器 25960  
            - [div] 编组 16  42×29 | r=16 | border=1 #FFFFFF
              - [span] 起  font=PingFang SC 21.84 500 #FFFFFF
            - [span] 折  font=MFYuanHei 42.0 None #FFFFFF
      - [img] 分割  1×88
      - [div] 容器文案 25964  
        - [span] 快送优惠券  font=MFYuanHei 48.0 None #FFFFFF
        - [span] *规则详见优惠券列表  font=PingFang SC 24.0 None #FFFFFF
      - [div] 容器 25920  192×107
        - [div] 矩形 2279  236×142 | bg=linear-gradient(145deg, #FFB153 1%, #FF8E07 100%)
    - [div] 券  662×160 | bg=linear-gradient(137deg, rgba(255,229,69,0.75) 0%, rgba(255,1 | r=44 | shadow
      - [div] 数字  286×107
        - [div] 容器 25963  
          - [span] 免单  font=MF YuanHei 75.0 None #FFFFFF
      - [img] 分割  1×88
      - [div] 容器文案 25964  
        - [span] 快送优惠券  font=MFYuanHei 48.0 None #FFFFFF
        - [span] *规则详见优惠券列表  font=PingFang SC 24.0 None #FFFFFF
      - [div] 容器 25920  192×107
        - [div] 矩形 2279  236×142 | bg=linear-gradient(145deg, #FFB153 1%, #FF8E07 100%)

## CTA · 弹窗（收下）

- [div] @资源位固有-cta  438×136
  - [div] 按钮  438×136 | bg=linear-gradient(102deg, #FFA529 0%, #FF5D08 100%), linear-gr | r=82 | border=12 #FFFFFF
    - [span] 收下  font=MFYuanHei 72.0 None #FFFFFF

## CTA · 地址栏（去下单）

- [div] @资源位固有-cta  112×42
  - [div] 按钮  112×42 | bg=#FF6435 | r=92 | border=2 #FFFFFF
    - [span] 去下单  font=Alimama ShuHeiTi 22.0 700 #FFFFFF

## CTA · 微信（领券下单）

- [div] @资源位固有-cta  197×58 | shadow
  - [div] 编组 6  197×58 | bg=linear-gradient(180deg, #FFAD32 0%, #F75220 100%) | r=34
    - [div] 容器 25903  
      - [span] 领券下单  font=MFYuanHei 29.52 None #FFFFFF
    - [div] 矩形 2399  
      - [img]   src=./asset/icons/svg_3b3df714.svg

## 超级banner 领图形

该元素为固定图形（橙色圆形+白色「领」字），仅在超级banner出现，已导出为位图 `assets/fixed/cta-banner.png`（@3x）。
## 「领」按钮（3 个资源位，圆形颜色不同）

结构：圆形（ellipse，可改色）+ 白色「领」字路径 + 投影。矢量源：`assets/vectors/ling-*.svg`。

| 资源位 | 渲染尺寸 | 圆形颜色 | 圆形半径 | 位置 |
|---|---|---|---|---|
| 主端首页-超级banner | 126×126 | #FF6435 | 63 | (557,27) |
| 青桔-cross | 101×101 | #FF5296 | 50.5 | 按 frame |
| 顺风车690×180 | 126×126 | #FF5296 | 63 | (541,27) |

- 「领」字始终白色（#FFFFFF），路径固定
- 圆形颜色/尺寸随资源位配置；投影 drop-shadow(0 5px 7px)

## 底部留白 home-bar

- 白色矩形 1242×383，位于 (0,2304)，填充 #FFFFFF
- 参数化（非位图）
