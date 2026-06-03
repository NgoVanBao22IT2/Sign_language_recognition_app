# Ghi chú học tập cho huấn luyện mô hình (tóm lược)

Tài liệu này là bản tóm tắt, lọc lại những nội dung cốt lõi cần biết để làm việc với pipeline huấn luyện trong project.

## 1) Toàn cảnh pipeline

1.  Xác định từ vựng mục tiêu và ánh xạ lớp (label map).
2.  Thu thập video (video người dùng + video WLASL).
3.  Trích xuất keypoint bằng MediaPipe cho từng khung hình.
4.  Chuẩn hoá và chuyển chuỗi keypoint về định dạng đầu vào cho TGCN.
5.  Huấn luyện mô hình TGCN với chia tập train/val và cân bằng lớp.
6.  Đánh giá bằng accuracy, ma trận nhầm lẫn và báo cáo phân loại.
7.  Xuất checkpoint tốt nhất để dùng cho inference trong backend.

## 2) Các khái niệm cốt lõi cần nắm

### A. Dữ liệu và nhãn

- Hiểu cấu trúc `label map` (từ → id) và tầm quan trọng của việc ánh xạ nhất quán.
- Cách chọn lớp mục tiêu:
  - Lọc theo tần suất mẫu (`prune_vocab.py`)
  - Chọn thủ công bộ từ 30 từ thực dụng (`finalize_30_vocab.py`)

### B. Biểu diễn keypoint

- Nắm MediaPipe Holistic:
  - Pose: 33 điểm
  - Tay trái: 21 điểm
  - Tay phải: 21 điểm
- Mỗi khung hình thô có dạng `(75, 3)` (x, y, z) hoặc các biến thể dẹt.
- Hiểu cách nội suy các khung thiếu điểm để ổn định chuỗi.

### C. Chuẩn hoá chuỗi

- Chuẩn hoá theo mũi làm gốc và khoảng cách giữa vai làm thang đo.
- Chọn 55 khớp cho TGCN (`BODY_INDICES + HAND_INDICES`).
- Giữ kênh XY và dẹt về `(55, T*2)` theo mong đợi của model.
- Lấy mẫu temporal cố định (`NUM_SAMPLES`, mặc định 30).

### D. Mô hình đồ thị (TGCN)

- Hiểu GCN với ma trận attention học được (`att` 55x55).
- Nắm `GC_Block` (residual) kết hợp dropout, batchnorm và hàm kích hoạt `tanh`.
- Đầu ra phân loại: tổng hợp theo thời gian/nút rồi qua lớp `Linear` ra `num_classes`.

### E. Chiến lược huấn luyện

- Cân bằng lớp bằng cách oversampling các lớp ít mẫu.
- Chia tách train/val theo lớp.
- Optimizer: `Adam`.
- Scheduler: `ReduceLROnPlateau`.
- Early stopping dựa trên validation loss với patience.
- Hỗ trợ lưu và khôi phục checkpoint để tiếp tục huấn luyện.

### F. Đánh giá và kiểm tra

- Các metric chính:
  - top-1 accuracy (chỉ số chính)
  - top-k (top-3, top-5, ...) dùng trong baseline WLASL
- Kết quả/artefact cần quan sát:
  - `best_tgcn_model_30.pth`
  - `training_history.png`
  - `confusion_matrix.png`
  - `classification_report.txt`

## 3) Bản đồ file: mỗi script dạy gì

### Chuẩn bị vocab và dữ liệu

- `finalize_30_vocab.py`: file chọn 30 từ cuối cùng (thủ công).
- `prune_vocab.py`: chọn top các lớp theo số lượng mẫu.
- `check_100_goal.py`: phân tích thiếu/mất để đạt 100 mẫu/lớp.

### Trích xuất và dọn dẹp dữ liệu

- `extract_wlasl_to_training.py`: ghép video người dùng với metadata WLASL và xuất keypoints.
- `extract_final_features.py`: trích xuất keypoint song song từ danh sách CSV.
- `cleanup_keypoints.py`: chuẩn hoá/di chuyển các file `.npy` lỏng vào thư mục label.
- `cleanup_final_data.py`: xóa các lớp không thuộc label map cuối.
- `full_count.py`: đếm số mẫu mỗi lớp.

### Huấn luyện và mô hình

- `train_tgcn_final.py`: pipeline huấn luyện chính của project.
- `WLASL/inference_utils.py`: tiền xử lý dùng chung để đảm bảo inference nhất quán.
- `WLASL/code/TGCN/tgcn_model.py`: hiện thực mô hình graph.
- `WLASL/code/TGCN/sign_dataset.py`: chiến lược lấy mẫu và dataset của WLASL.
- `WLASL/code/TGCN/train_tgcn.py`: vòng huấn luyện baseline gốc.
- `WLASL/code/TGCN/test_tgcn.py`: luồng kiểm thử top-k.

## 4) Thứ tự học gợi ý

1.  Mở `final_label_map.json` để xem tên lớp và ánh xạ.
2.  Đọc `extract_wlasl_to_training.py` và `extract_final_features.py` (nguồn dữ liệu → keypoints).
3.  Nghiên cứu hàm tiền xử lý trong `WLASL/inference_utils.py`.
4.  Đọc `train_tgcn_final.py` từ đầu tới cuối để hiểu luồng huấn luyện.
5.  Đi sâu `WLASL/code/TGCN/tgcn_model.py` để hiểu kiến trúc GCN.
6.  Phân tích báo cáo (ma trận nhầm lẫn, classification report) để tìm lỗi.

## 5) Rủi ro quan trọng cần lưu ý

- Nhiều script dùng đường dẫn tuyệt đối (`d:\...`) — không di động, cần sửa khi chạy trên máy khác.
- Có hai luồng xử lý (flow project custom và WLASL baseline); tránh trộn `label map` gây nhầm lẫn.
- Nếu preprocessing của inference khác preprocessing khi huấn luyện sẽ làm giảm accuracy.
- Một số script dọn dẹp có thể xoá/di chuyển file (hủy dữ liệu) — sao lưu trước khi chạy.

## 6) Checklist thực hành (Hands-on)

- [ ] Tạo/kiểm tra `label map` cuối cùng.
- [ ] Đếm số mẫu mỗi lớp và xác định lớp yếu.
- [ ] Trích xuất keypoints cho tất cả video.
- [ ] Kiểm tra cấu trúc thư mục `keypoints/<WORD>/*.npy`.
- [ ] Chạy huấn luyện và kiểm tra việc lưu checkpoint.
- [ ] Kiểm tra ma trận nhầm lẫn để tìm cặp lớp dễ nhầm lẫn.
- [ ] So sánh tiền xử lý inference và train để đảm bảo khớp nhau.

## 7) Lý thuyết tối thiểu nên ôn

- Mô hình không gian-thời gian (spatio-temporal) cho chuỗi skeleton.
- Cơ bản về graph convolution và ma trận adjacency học được.
- Xử lý mất cân bằng dữ liệu (oversampling vs weighted loss).
- Ảnh hưởng của lấy mẫu temporal và augmentation tới độ bền mô hình.
- Vấn đề tổng quát hoá qua người diễn và camera khác nhau trong sign language.
