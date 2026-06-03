
import os
import json
import torch
import torch.nn as nn
import torch.optim as optim
import numpy as np
from tqdm import tqdm
from torch.utils.data import Dataset, DataLoader
import sys
import argparse

"""
File: train_tgcn_final.py
Mục đích: pipeline huấn luyện TGCN dùng các file keypoints (.npy) đã trích xuất.

Luồng chính:
- Tạo dataset từ thư mục `keypoints/<WORD>/*.npy` (lấy mẫu, cân bằng lớp)
- Tiền xử lý chuỗi (reshape, chuẩn hoá theo nose và shoulder, chọn 55 khớp, sampling)
- Khởi tạo mô hình GCN_muti_att và vòng huấn luyện/validate
- Lưu checkpoint, lưu best model, xuất báo cáo/ma trận nhầm lẫn

"""

# Thư mục dự án
FINAL_DIR = os.path.dirname(os.path.abspath(__file__))
WLASL_DIR = os.path.abspath(os.path.join(FINAL_DIR, '..', 'WLASL'))

# Thêm đường dẫn tới mã TGCN gốc
sys.path.append(os.path.join(WLASL_DIR, 'code', 'TGCN'))
try:
    from tgcn_model import GCN_muti_att
except ModuleNotFoundError:
    print("Error: Could not find TGCN code folder.")
    sys.exit(1)

# Đường dẫn dữ liệu và label map
KEYPOINTS_DIR = os.path.join(FINAL_DIR, 'keypoints')
LABEL_MAP_FILE = os.path.join(FINAL_DIR, 'final_label_map.json')

# Một số hằng số mặc định cho sampling và model
NUM_SAMPLES = 30   # số khung mẫu cố định đưa vào model
HIDDEN_SIZE = 128  # kích thước ẩn cho GCN
NUM_STAGES = 20    # số GC_Block lặp

# Chỉ số khớp đã chọn (phải đồng bộ với inference)
BODY_INDICES = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24]
HAND_INDICES = list(range(33, 75))  # 21 LH + 21 RH
TGCN_INDICES = BODY_INDICES + HAND_INDICES  # 55 joints


class TGCN_Folder_Dataset(Dataset):
    """Dataset đọc keypoints từ thư mục, hỗ trợ cân bằng lớp bằng oversampling.

    Quy trình:
    - Với mỗi từ (word) trong label_map, đọc tất cả file `.npy` trong `keypoints/<word>`
    - Trộn ngẫu nhiên và chia theo `split_ratio` (mặc định 0.85) để lấy train/val
    - Nếu là train: oversample các lớp nhỏ đến bằng lớp lớn nhất (target_count)
    - __getitem__:
      + Load .npy (nhiều định dạng cũ: 2D flattened 225/150/110) → reshape về (T,75,3)
      + Chuẩn hoá: trừ nose, chia cho khoảng cách hai vai
      + Chọn 55 khớp, augmentation (random time scaling, gaussian noise) khi is_train
      + Sample cố định `NUM_SAMPLES` theo linspace
      + Trả về tensor shape (55, NUM_SAMPLES*2) và label
    """

    def __init__(self, label_map, is_train=True, split_ratio=0.85, balance_limit=None):
        self.samples = []
        self.labels = []
        self.is_train = is_train

        # Tập trung các file theo lớp
        max_class_count = 0
        word_data = {}

        for word, idx in label_map.items():
            word_dir = os.path.join(KEYPOINTS_DIR, word)
            if os.path.exists(word_dir):
                files = [os.path.join(word_dir, f) for f in os.listdir(word_dir) if f.endswith('.npy')]
                if len(files) > 0:
                    np.random.shuffle(files)
                    split_idx = int(len(files) * split_ratio)
                    selected = files[:split_idx] if is_train else files[split_idx:]
                    if len(selected) > 0:
                        word_data[idx] = selected
                        if len(selected) > max_class_count:
                            max_class_count = len(selected)

        # Nếu là train, chúng ta oversample đến target_count = max_class_count
        target_count = max_class_count if is_train else None
        for idx, files in word_data.items():
            current_files = list(files)
            if is_train and target_count:
                while len(current_files) < target_count:
                    # Thêm bản sao từ files để cân bằng
                    current_files.extend(files[:target_count - len(current_files)])
            for f in current_files:
                self.samples.append(f)
                self.labels.append(idx)

        print(f"--- Loaded {'TRAIN' if is_train else 'VALID'} Data ---")
        print(f" Total samples after balancing: {len(self.samples)} | Samples per class: {target_count if is_train else 'Variable'}")

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        """Trả về (input_tensor, label)

        Xử lý robust với nhiều định dạng `.npy` cũ (flattened 225, 150, 110)
        và đảm bảo đầu ra luôn là tensor float shape (55, NUM_SAMPLES*2).
        """
        try:
            seq = np.load(self.samples[idx])
            # Một số file lưu ở dạng 2D flattened, xử lý để đưa về (T,75,3)
            if len(seq.shape) == 2:
                if seq.shape[1] == 225:
                    seq = seq.reshape(-1, 75, 3)
                elif seq.shape[1] == 150:
                    # thiếu kênh z -> thêm cột z zeros
                    seq = seq.reshape(-1, 75, 2)
                    z = np.zeros((seq.shape[0], 75, 1))
                    seq = np.concatenate([seq, z], axis=2)
                elif seq.shape[1] == 110:
                    # định dạng chỉ giữ 55 khớp × 2
                    new_seq = np.zeros((seq.shape[0], 75, 3))
                    temp_2d = seq.reshape(-1, 55, 2)
                    for i, real_idx in enumerate(TGCN_INDICES):
                        new_seq[:, real_idx, :2] = temp_2d[:, i, :]
                    seq = new_seq

            # Chuẩn hoá theo nose origin và khoảng cách vai
            T = seq.shape[0]
            res_seq = np.zeros((T, 75, 3))
            for i in range(T):
                nose = seq[i, 0]
                s1, s2 = seq[i, 11], seq[i, 12]
                dist = np.linalg.norm(s1 - s2)
                if dist == 0:
                    dist = 1.0
                if not np.all(nose == 0):
                    for j in range(75):
                        if not np.all(seq[i, j] == 0):
                            res_seq[i, j] = (seq[i, j] - nose) / dist

            # Chọn 55 khớp và chỉ lấy XY
            seq_55 = res_seq[:, TGCN_INDICES, :2]

            # Augmentation đơn giản khi huấn luyện: time-scaling và gaussian noise
            if self.is_train and T > 5:
                if np.random.rand() > 0.5:
                    fact = np.random.uniform(0.8, 1.2)
                    new_T = max(5, int(T * fact))
                    indices = np.linspace(0, T - 1, new_T).astype(int)
                    seq_55 = seq_55[indices]
                    T = new_T
                if np.random.rand() > 0.8:
                    seq_55 += np.random.normal(0, 0.002, seq_55.shape)

            # Lấy mẫu cố định NUM_SAMPLES bằng linspace
            indices = np.linspace(0, T - 1, NUM_SAMPLES).astype(int)
            sampled_seq = seq_55[indices]
            seq_flat = sampled_seq.transpose(1, 0, 2).reshape(55, -1)
            return torch.FloatTensor(seq_flat), torch.tensor(self.labels[idx])
        except Exception:
            # Nếu có lỗi khi đọc file, trả tensor zeros để không làm đứt pipeline
            return torch.zeros((55, NUM_SAMPLES*2)), torch.tensor(self.labels[idx])


def train(output_dir=None):
    """Hàm chính chạy huấn luyện và đánh giá.

    Các bước:
    - Chuẩn bị output paths, load label_map
    - Tạo datasets và dataloader
    - Khởi tạo model, optimizer, scheduler, criterion
    - Nếu có checkpoint -> resume
    - Vòng epoch: huấn luyện 1 epoch -> validate -> cập nhật scheduler
    - Lưu checkpoint mỗi epoch, lưu model tốt nhất theo val acc
    - Early stopping theo patience trên v_loss
    - Cuối cùng vẽ đồ thị lịch sử và xuất confusion matrix + báo cáo
    """
    if not output_dir:
        output_dir = "."
    os.makedirs(output_dir, exist_ok=True)

    model_save_path = os.path.join(output_dir, 'best_tgcn_model_30.pth')
    checkpoint_path = os.path.join(output_dir, 'latest_checkpoint.pth')
    history_img_path = os.path.join(output_dir, 'training_history.png')
    cm_img_path = os.path.join(output_dir, 'confusion_matrix.png')
    report_txt_path = os.path.join(output_dir, 'classification_report.txt')

    if not os.path.exists(LABEL_MAP_FILE):
        print(f"Error: {LABEL_MAP_FILE} not found.")
        return
    with open(LABEL_MAP_FILE, 'r') as f:
        label_map = json.load(f)
    num_classes = len(label_map)
    id_to_word = {v: k for k, v in label_map.items()}

    # --- Diagnostics cơ bản ---
    print(f"🔍 Working Directory: {os.getcwd()}")
    print(f"🔍 Keypoints Path: {KEYPOINTS_DIR}")
    if os.path.exists(KEYPOINTS_DIR):
        total_files = 0
        for root, dirs, files in os.walk(KEYPOINTS_DIR):
            total_files += len([f for f in files if f.endswith('.npy')])
        print(f"📂 ✅ Tổng cộng tìm thấy {total_files} file keypoints (.npy) trong các thư mục con.")

    # Tạo dataset và dataloader
    train_dataset = TGCN_Folder_Dataset(label_map, is_train=True, balance_limit=100)
    val_dataset = TGCN_Folder_Dataset(label_map, is_train=False, balance_limit=100)
    train_loader = DataLoader(train_dataset, batch_size=64, shuffle=True)
    val_loader = DataLoader(val_dataset, batch_size=64, shuffle=False)

    # Thiết lập device và model
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    model = GCN_muti_att(input_feature=NUM_SAMPLES*2, hidden_feature=HIDDEN_SIZE,
                         num_class=num_classes, p_dropout=0.3, num_stage=NUM_STAGES).to(device)

    optimizer = optim.Adam(model.parameters(), lr=0.001)
    scheduler = optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode='min', factor=0.5, patience=8)
    criterion = nn.CrossEntropyLoss()

    # --- Resume logic để tiếp tục huấn luyện nếu có checkpoint ---
    start_epoch = 0
    best_val_acc = 0
    best_val_loss = float('inf')
    trigger_times = 0
    history = {'train_acc': [], 'val_acc': [], 'train_loss': [], 'val_loss': []}

    if os.path.exists(checkpoint_path):
        print(f"♻️  Phát hiện checkpoint tại {checkpoint_path}. Đang khôi phục quá trình huấn luyện...")
        checkpoint = torch.load(checkpoint_path, map_location=device)
        model.load_state_dict(checkpoint['model_state_dict'])
        optimizer.load_state_dict(checkpoint['optimizer_state_dict'])
        start_epoch = checkpoint['epoch'] + 1
        best_val_acc = checkpoint['best_val_acc']
        best_val_loss = checkpoint.get('best_val_loss', float('inf'))
        history = checkpoint['history']
        print(f"🚀 Tiếp tục từ Epoch {start_epoch}. Kỷ lục Acc cũ: {best_val_acc:.4f}")

    epochs = 80
    patience = 15

    print(f"Starting training on {device.type.upper()}...")
    try:
        for epoch in range(start_epoch, epochs):
            # --- Train loop ---
            model.train()
            train_loss, correct_train = 0, 0
            for x, y in tqdm(train_loader, desc=f"Epoch {epoch+1}/{epochs}"):
                x, y = x.to(device), y.to(device)
                optimizer.zero_grad()
                output = model(x)
                loss = criterion(output, y)
                loss.backward()
                optimizer.step()
                train_loss += loss.item()
                _, pred = torch.max(output.data, 1)
                correct_train += (pred == y).sum().item()

            # --- Validation loop ---
            model.eval()
            val_loss, correct_val = 0, 0
            with torch.no_grad():
                for x, y in val_loader:
                    x, y = x.to(device), y.to(device)
                    output = model(x)
                    loss = criterion(output, y)
                    val_loss += loss.item()
                    _, pred = torch.max(output.data, 1)
                    correct_val += (pred == y).sum().item()

            # Tính metric
            t_acc = correct_train / len(train_dataset)
            v_acc = correct_val / len(val_dataset)
            v_loss = val_loss / len(val_loader)
            history['train_acc'].append(t_acc)
            history['val_acc'].append(v_acc)
            history['train_loss'].append(train_loss / len(train_loader))
            history['val_loss'].append(v_loss)

            # Cập nhật scheduler theo validation loss
            scheduler.step(v_loss)

            # Lưu model tốt nhất theo val acc
            if v_acc > best_val_acc:
                best_val_acc = v_acc
                torch.save(model.state_dict(), model_save_path)
                print(f" [SAVE] Model đạt Acc mới: {best_val_acc:.4f}")

            # Lưu checkpoint để resume
            torch.save({
                'epoch': epoch,
                'model_state_dict': model.state_dict(),
                'optimizer_state_dict': optimizer.state_dict(),
                'best_val_acc': best_val_acc,
                'best_val_loss': best_val_loss,
                'history': history
            }, checkpoint_path)

            # Early stopping dựa trên validation loss
            if v_loss < best_val_loss:
                best_val_loss = v_loss
                trigger_times = 0
            else:
                trigger_times += 1
                if trigger_times >= patience:
                    print(f"\n[EARLY STOP] Loss không giảm sau {patience} epoch. Dừng huấn luyện.")
                    break

            print(f" Acc: T={t_acc:.4f}, V={v_acc:.4f} | Loss: V={v_loss:.4f} | Patience: {trigger_times}/{patience}")
    except KeyboardInterrupt:
        print("Training stopped manually.")

    # --- Reporting: vẽ lịch sử, ma trận nhầm lẫn, classification report ---
    try:
        import matplotlib.pyplot as plt
        import seaborn as sns
        from sklearn.metrics import confusion_matrix, classification_report

        plt.figure(figsize=(12, 5))
        plt.subplot(1, 2, 1)
        plt.plot(history['train_acc'], label='Train')
        plt.plot(history['val_acc'], label='Val')
        plt.title('Accuracy')
        plt.legend()
        plt.subplot(1, 2, 2)
        plt.plot(history['train_loss'], label='Train')
        plt.plot(history['val_loss'], label='Val')
        plt.title('Loss')
        plt.legend()
        plt.savefig(history_img_path)

        if os.path.exists(model_save_path):
            model.load_state_dict(torch.load(model_save_path))
            model.eval()
            preds, targets = [], []
            with torch.no_grad():
                for x, y in val_loader:
                    out = model(x.to(device))
                    _, p = torch.max(out, 1)
                    preds.extend(p.cpu().numpy())
                    targets.extend(y.numpy())

            cm = confusion_matrix(targets, preds)
            plt.figure(figsize=(15, 12))
            sns.heatmap(cm, annot=True, fmt='d', cmap='Blues', xticklabels=id_to_word.values(), yticklabels=id_to_word.values())
            plt.savefig(cm_img_path)

            report = classification_report(targets, preds, target_names=[id_to_word[i] for i in range(num_classes)])
            with open(report_txt_path, 'w') as f:
                f.write(report)
            print(f"Reports saved to {output_dir}")
    except Exception as e:
        print(f"Reporting failed: {e}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=str, default=None)
    args = parser.parse_args()
    train(output_dir=args.output)
